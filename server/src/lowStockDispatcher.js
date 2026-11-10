/**
 * Refill warnings (FR-37).
 *
 * The in-app banner and Supply badge are the delivery that cannot be lost: the app derives
 * them from the count itself (it-5 D7). This push is a second channel. The database claims
 * each warning (claim_low_stock_warning), so a refill that lands between the read and the
 * claim is never stamped as warned (C29). JS never writes to inventory.
 *
 * Not time-critical: the threshold is in days, so a warning waits for a civil hour.
 */

/**
 * Whether the local hour in the user's timezone falls inside the window in which a supply
 * warning may be sent. The database applies the same rule inside the claim.
 */
export function isWithinQuietHours(now, timezone, fromHour, toHour) {
  const localHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Manila',
      hour: 'numeric',
      // h23, so midnight reads as 0 and never as 24.
      hourCycle: 'h23',
    }).format(now),
  )
  if (fromHour <= toHour) {
    return localHour >= fromHour && localHour < toHour
  }
  return localHour >= fromHour || localHour < toHour
}

function emptySummary() {
  return {
    considered: 0,
    claimed: 0,
    pushed: 0,
    inAppOnly: 0,
    deferred: 0,
    skipped: 0,
    failed: 0,
    pushFailed: 0,
    sent: 0,
  }
}

export function createLowStockDispatcher({ repo, transport, timing, logger = console }) {
  /** One medicine; never throws. Returns the summary key to count. */
  async function handle(item, now) {
    let isOpen
    try {
      isOpen = isWithinQuietHours(now, item.owner_timezone, timing.lowStockFromHour, timing.lowStockToHour)
    } catch (error) {
      // A timezone ICU does not know (Postgres may accept it) fails this item only. The claim's
      // own timezone rule in the database stays the authority.
      logger.error(`[low-stock] quiet-hours check failed for medication ${item.medication_id}: ${error.message}`)
      return ['failed']
    }
    // Outside the window is not a miss: the next pass inside it picks the item up.
    if (!isOpen) return ['deferred']
    let result
    try {
      result = await repo.claimLowStockWarning(item.medication_id, now)
    } catch (error) {
      logger.error(`[low-stock] claim failed for medication ${item.medication_id}: ${error.message}`)
      return ['failed']
    }
    if (!result?.claimed) return [result?.reason === 'quiet_hours' ? 'deferred' : 'skipped']

    let tokens
    try {
      tokens = (await repo.findDeviceTokens(result.owner_id)).map((device) => device.fcm_token)
    } catch (error) {
      logger.error(`[low-stock] device lookup failed for medication ${item.medication_id}: ${error.message}`)
      return ['claimed', 'pushFailed']
    }
    // No device: the in-app banner is the delivery, so this is not a failure (C31).
    if (tokens.length === 0) return ['claimed', 'inAppOnly']
    try {
      await transport.send({
        tokens,
        payload: buildLowStockPayload({ ...result.payload, medication_id: item.medication_id }),
      })
      return ['claimed', 'pushed']
    } catch (error) {
      logger.error(`[low-stock] send failed for medication ${item.medication_id}: ${error.message}`)
      return ['claimed', 'pushFailed']
    }
  }

  return {
    async dispatch(now) {
      let summary = emptySummary()
      let items
      try {
        items = await repo.findLowStockMedications()
      } catch (error) {
        logger.error(`[low-stock] could not read supply: ${error.message}`)
        return { ...summary, failed: 1 }
      }
      for (const item of items) {
        if (item.low_stock_notified_at) continue
        const keys = await handle(item, now)
        summary = keys.reduce((acc, key) => ({ ...acc, [key]: acc[key] + 1 }), {
          ...summary,
          considered: summary.considered + 1,
        })
      }
      // `sent` keeps the scheduler's log line meaningful: a claimed warning is delivered in-app.
      return { ...summary, sent: summary.claimed }
    },
  }
}

const REFILL = 'Time to arrange a refill.'

function howLong(days) {
  if (days < 1) return 'Less than a day left.'
  if (days < 2) return 'About 1 day left.'
  return `About ${Math.floor(days)} days left.`
}

/**
 * Mockup 175: "Metformin is running low / About 2 days left. Time to arrange a refill."
 * The user's own supply on their own device, so the name is shown (NFR-18 does not apply).
 */
export function buildLowStockPayload(p) {
  const name = p.medication_name
  const days = p.days_remaining === null || p.days_remaining === undefined ? null : Number(p.days_remaining)
  const data = { kind: 'low_stock', medicationId: p.medication_id }
  if (p.is_out) return { title: `${name} has run out`, body: REFILL, data }
  return {
    title: `${name} is running low`,
    body: days === null || Number.isNaN(days) ? REFILL : `${howLong(days)} ${REFILL}`,
    data,
  }
}

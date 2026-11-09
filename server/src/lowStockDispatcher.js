/**
 * Refill warnings (FR-37).
 *
 * The remaining count falls by one on each confirmed dose, so this is the one
 * notification the user gets without having done anything — which is the
 * point: the warning exists to reach them before the supply runs out, at a
 * moment they would otherwise have no reason to check.
 *
 * Unlike a dose prompt or a companion alert, this is not time-critical. The
 * threshold is expressed in days precisely so there is slack, so a warning
 * waits for a civil hour rather than arriving at three in the morning.
 */

/**
 * Whether the local time where the user is falls inside the window in which a
 * supply warning may be sent.
 *
 * Computed from the account's own timezone rather than the server's, for the
 * same reason every other date in this system is (docs/decisions.md, D-06b).
 */
export function isWithinQuietHours(now, timezone, fromHour, toHour) {
  const localHour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone || 'Asia/Manila',
      hour: 'numeric',
      hour12: false,
    }).format(now),
  )

  // A window that does not wrap midnight, which both defaults satisfy.
  if (fromHour <= toHour) {
    return localHour >= fromHour && localHour < toHour
  }
  // A wrapping window, should anyone ever configure one.
  return localHour >= fromHour || localHour < toHour
}

export function createLowStockDispatcher({ repo, transport, timing, logger = console }) {
  return {
    async dispatch(now) {
      const summary = { considered: 0, sent: 0, deferred: 0, skipped: 0, failed: 0 }

      const items = await repo.findLowStockMedications()

      for (const item of items) {
        // Already warned. Cleared by record_refill(), so a medication that
        // runs low again after a refill is warned about again.
        if (item.low_stock_notified_at) continue

        summary.considered += 1

        if (
          !isWithinQuietHours(
            now,
            item.owner_timezone,
            timing.lowStockFromHour,
            timing.lowStockToHour,
          )
        ) {
          // Not an error, and not a miss — the next pass inside the window
          // picks it up. The threshold gives days of slack for exactly this.
          summary.deferred += 1
          continue
        }

        const claimed = await repo.claimLowStockWarning(item.medication_id, now)
        if (!claimed) {
          summary.skipped += 1
          continue
        }

        const tokens = (await repo.findDeviceTokens(item.owner_id)).map(
          (device) => device.fcm_token,
        )

        if (tokens.length === 0) {
          summary.failed += 1
          continue
        }

        try {
          await transport.send({
            tokens,
            payload: buildLowStockPayload(item),
          })
          summary.sent += 1
        } catch (error) {
          logger.error(
            `[low-stock] send failed for medication ${item.medication_id}: ${error.message}`,
          )
          summary.failed += 1
        }
      }

      return summary
    },
  }
}

/**
 * The warning names the medication and says how long is left.
 *
 * This goes to the user's own device about their own supply, so the
 * withholding that governs a companion alert (NFR-18) does not apply. A
 * warning that did not say which medicine was running out would send someone
 * to the pharmacy without knowing what to ask for.
 */
export function buildLowStockPayload(item) {
  const days = item.days_remaining
  const howLong =
    days === null || days === undefined
      ? 'is running low'
      : days < 1
        ? 'runs out today'
        : days < 2
          ? 'has about a day left'
          : `has about ${Math.floor(days)} days left`

  return {
    title: 'Time to arrange a refill',
    body: `Your ${item.medication_name} ${howLong}.`,
    data: {
      kind: 'low_stock',
      medicationId: item.medication_id,
    },
  }
}

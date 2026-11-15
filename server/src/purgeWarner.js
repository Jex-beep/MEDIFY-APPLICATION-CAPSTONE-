import { purgeWarningText } from './purgeWarningCopy.js'

/** Accounts asked for per batch; a full batch means more may be due. */
export const WARNING_BATCH = 25
/** Batches per run at most, so one run stays short; the rest wait for the next run. */
export const MAX_WARNING_BATCHES = 4

/**
 * Sends the FR-05a warning: a deactivated account will be purged in thirty days.
 *
 * The database decides who is due, fixes the date the text states and hands out the number
 * (claim_purge_warning). The warning counts only once the gateway accepted the text and that
 * was recorded (record_purge_warning_sent); the purge is impossible before then. So every
 * failure here is on the safe side: a text that was not accepted, a crash between sending and
 * recording, or a gateway that reaches no phone all mean "not warned", and the account stays.
 * A claim that was never recorded is offered again after an hour; a second text is harmless.
 *
 * Logs counts only: never an account id or a number.
 */
export function createPurgeWarner({ repo, sms, logger = console, clock = () => new Date() }) {
  async function warnOne(id, now) {
    try {
      const claim = await repo.claimPurgeWarning(id, now)
      if (claim?.claimed !== true) return 'skipped'
      const answer = await sms.send({ to: claim.phone, body: purgeWarningText(claim.keep_until) })
      if (answer?.accepted !== true) return 'held'
      // Recorded with the time after the gateway answered, never an earlier one.
      const record = await repo.recordPurgeWarningSent(
        id,
        claim.deactivated_at,
        answer.reference ?? null,
        clock(),
      )
      // 'stale': the person reactivated while the text was on its way. Nothing to record.
      return record?.recorded === true ? 'sent' : 'skipped'
    } catch {
      return 'failed'
    }
  }

  /** With no gateway that reaches a phone, nothing is claimed: only say what is waiting. */
  async function reportHeld(now) {
    const ids = await repo.findDuePurgeWarnings(now, WARNING_BATCH)
    if (ids.length > 0) {
      const count = ids.length === WARNING_BATCH ? `${WARNING_BATCH} or more` : String(ids.length)
      logger.warn(
        `[purge-warning] ${count} warning(s) waiting: no SMS gateway is set up, ` +
          'so no deactivated account will be erased',
      )
    }
    return { sent: 0, held: ids.length, skipped: 0, failed: 0 }
  }

  return {
    async run(now) {
      if (sms.delivers !== true) return reportHeld(now)

      const counts = { sent: 0, held: 0, skipped: 0, failed: 0 }
      for (let batch = 0; batch < MAX_WARNING_BATCHES; batch += 1) {
        const ids = await repo.findDuePurgeWarnings(now, WARNING_BATCH)
        const outcomes = []
        for (const id of ids) outcomes.push(await warnOne(id, now))
        for (const outcome of outcomes) counts[outcome] += 1
        // A batch with nothing sent would only find the same accounts again.
        if (ids.length < WARNING_BATCH || !outcomes.includes('sent')) break
      }
      if (counts.sent || counts.held || counts.failed) {
        logger.info(
          `[purge-warning] sent ${counts.sent}, not accepted ${counts.held}, ` +
            `skipped ${counts.skipped}, failed ${counts.failed}`,
        )
      }
      return counts
    },
  }
}

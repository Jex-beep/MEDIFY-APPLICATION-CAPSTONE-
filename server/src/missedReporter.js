import { buildMissedReportPayload } from './missedReportCopy.js'

/**
 * Accounts asked for per run. The list is ordered and re-asked every 15 minutes, so a larger
 * population is worked through over the following runs.
 */
export const REPORT_BATCH = 100

function emptySummary() {
  return {
    considered: 0,
    compiled: 0,
    notified: 0,
    inAppOnly: 0,
    empty: 0,
    waiting: 0,
    skipped: 0,
    failed: 0,
    pushFailed: 0,
  }
}

/**
 * Compiles each week's missed-dose report and pushes it to its owner (FR-39i, it-14 D5).
 *
 * The database decides who is due and compiles; the compiled row is what the app's card reads,
 * so it is the delivery that cannot be lost. The push is a second channel: sent once, never
 * retried (lose a push rather than send two), and never for a week with nothing missed.
 * No SMS, and never to a companion. Logs counts only, never an account id.
 */
export function createMissedReporter({ repo, transport, logger = console }) {
  async function pushTo(ownerId, report) {
    try {
      const tokens = (await repo.findDeviceTokens(ownerId)).map((device) => device.fcm_token)
      // No device: the in-app card is the delivery, so this is not a failure.
      if (tokens.length === 0) return 'inAppOnly'
      await transport.send({ tokens, payload: buildMissedReportPayload(report) })
      return 'notified'
    } catch (error) {
      logger.error(`[missed-report] push failed: ${error.message}`)
      return 'pushFailed'
    }
  }

  /** One account; never throws. Returns the summary keys to count. */
  async function handle(ownerId, now) {
    let result
    try {
      result = await repo.compileMissedReport(ownerId, now)
    } catch (error) {
      logger.error(`[missed-report] compile failed: ${error.message}`)
      return ['failed']
    }
    if (result?.compiled !== true) return [result?.reason === 'still_open' ? 'waiting' : 'skipped']
    if (result.missed_count === 0) return ['compiled', 'empty']
    return ['compiled', await pushTo(ownerId, result)]
  }

  return {
    async run(now) {
      let summary = emptySummary()
      let due
      try {
        due = await repo.findDueMissedReports(now, REPORT_BATCH)
      } catch (error) {
        logger.error(`[missed-report] could not list due reports: ${error.message}`)
        return { ...summary, failed: 1 }
      }
      for (const ownerId of due) {
        const keys = await handle(ownerId, now)
        summary = keys.reduce((acc, key) => ({ ...acc, [key]: acc[key] + 1 }), {
          ...summary,
          considered: summary.considered + 1,
        })
      }
      if (summary.compiled > 0) {
        logger.info(
          `[missed-report] ${summary.compiled} compiled, ${summary.notified} pushed, ` +
            `${summary.inAppOnly} in-app only, ${summary.empty} with nothing missed`,
        )
      }
      return summary
    },
  }
}

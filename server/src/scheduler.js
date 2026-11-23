import cron from 'node-cron'

import { graceDeadline } from './graceEvaluator.js'

/** Doses are topped up to the horizon at most this often (C7). */
export const TOP_UP_INTERVAL_MS = 60 * 60 * 1000

/** Due account deletions are purged at most this often (it-7 D7, FR-05). */
export const PURGE_INTERVAL_MS = 60 * 60 * 1000

/** Finished text-message records are cleaned up at most this often (it-16 D4). */
export const SMS_LEDGER_INTERVAL_MS = 60 * 60 * 1000

/** The weekly missed-dose reports are looked for at most this often (it-14 D6, FR-39i). */
export const REPORT_INTERVAL_MS = 15 * 60 * 1000

/**
 * The single entry point for all time-dependent work (NFR-11, NFR-14).
 *
 * One cron-driven job, firing each minute. Grace-period evaluation and prompt
 * dispatch happen here and nowhere else, so neither depends on the primary
 * user's device being awake, connected or in use — a phone that is switched off
 * cannot suppress an alert to their companion.
 *
 * A pass is never allowed to overlap itself: if one run is still working when
 * the next tick arrives, the tick is dropped. A slow database would otherwise
 * stack passes until they contend with each other.
 */
export function createScheduler({
  repo,
  timing,
  promptDispatcher,
  alertDispatcher,
  lowStockDispatcher,
  accountPurger,
  purgeWarner,
  smsDispatcher,
  missedReporter,
  smsLedgerCleaner,
  logger = console,
  clock = () => new Date(),
}) {
  let running = false
  let task = null
  let lastResult = null
  let lastTopUpAt = null
  let lastPurgeAt = null
  let lastReportAt = null
  let lastLedgerAt = null

  /**
   * Keeps every active account's doses materialised to the horizon, so a user
   * who never edits a medicine keeps getting prompts and alerts (C7). At most
   * hourly; a failure is logged and retried on the next pass, never thrown.
   */
  async function topUpIfDue(now) {
    if (lastTopUpAt && now.getTime() - lastTopUpAt.getTime() < TOP_UP_INTERVAL_MS) return null
    try {
      const inserted = await repo.topUpDoseEvents()
      lastTopUpAt = now
      return inserted
    } catch (error) {
      logger.error(`[scheduler] dose top-up failed: ${error.message}`)
      return null
    }
  }

  /** The FR-05a warnings. A failure is logged and never stops the purge that follows. */
  async function warnBeforePurge(now) {
    if (!purgeWarner) return null
    try {
      return await purgeWarner.run(now)
    } catch (error) {
      logger.error(`[scheduler] purge warnings failed: ${error.message}`)
      return { sent: 0, held: 0, skipped: 0, failed: 1 }
    }
  }

  /**
   * Warns accounts a year deactivated (FR-05a), then erases accounts whose time is up (FR-05,
   * FR-05a). At most hourly, and the first pass after start-up runs it. A failure is logged
   * and retried next time, never thrown.
   */
  async function purgeIfDue(now) {
    if (!accountPurger) return null
    if (lastPurgeAt && now.getTime() - lastPurgeAt.getTime() < PURGE_INTERVAL_MS) return null
    const purgeWarnings = await warnBeforePurge(now)
    try {
      const purges = await accountPurger.run(now)
      lastPurgeAt = now
      return { purges, purgeWarnings }
    } catch (error) {
      logger.error(`[scheduler] account purge failed: ${error.message}`)
      return { purges: { purged: 0, skipped: 0, failed: 1 }, purgeWarnings }
    }
  }

  /**
   * Hands the texts queued by the prompts and alerts just claimed to the gateway (it-13 D8).
   * Time-critical (NFR-06, NFR-09), so it runs straight after them. A failure is logged and
   * never stops the pass: the texts stay queued and the next minute tries again.
   */
  async function dispatchSms(now) {
    if (!smsDispatcher) return null
    try {
      return await smsDispatcher.dispatch(now)
    } catch (error) {
      logger.error(`[scheduler] text messages failed: ${error.message}`)
      return { claimed: 0, accepted: 0, notAccepted: 0, errors: 1 }
    }
  }

  /**
   * Compiles and pushes the weekly missed-dose reports (FR-39i). Not time-critical: at most
   * every 15 minutes, after the refill warnings. A failure is logged, never thrown, and the
   * next pass tries again.
   */
  async function reportIfDue(now) {
    if (!missedReporter) return null
    if (lastReportAt && now.getTime() - lastReportAt.getTime() < REPORT_INTERVAL_MS) return null
    try {
      const result = await missedReporter.run(now)
      lastReportAt = now
      return result
    } catch (error) {
      logger.error(`[scheduler] weekly reports failed: ${error.message}`)
      return { considered: 0, compiled: 0, failed: 1 }
    }
  }

  /**
   * Deletes finished text-message records past their retention (it-16 D4). Not time-critical:
   * at most hourly, after the account purge. A failure is logged, never thrown, and retried
   * on the next pass.
   */
  async function cleanSmsLedgerIfDue(now) {
    if (!smsLedgerCleaner) return null
    if (lastLedgerAt && now.getTime() - lastLedgerAt.getTime() < SMS_LEDGER_INTERVAL_MS) return null
    try {
      const result = await smsLedgerCleaner.run(now)
      lastLedgerAt = now
      return result
    } catch (error) {
      logger.error(`[scheduler] text record clean-up failed: ${error.message}`)
      return { deleted: 0, failed: 1 }
    }
  }

  async function dispatchLowStock(now) {
    if (!lowStockDispatcher) return { sent: 0, deferred: 0, failed: 0 }
    try {
      return await lowStockDispatcher.dispatch(now)
    } catch (error) {
      logger.error(`[scheduler] refill warnings failed: ${error.message}`)
      return { sent: 0, deferred: 0, failed: 1 }
    }
  }

  async function runOnce() {
    if (running) {
      logger.warn('[scheduler] previous pass still running, skipping this tick')
      return { skipped: true }
    }

    running = true
    const startedAt = clock()

    try {
      const doses = await repo.findDueDoses(startedAt)

      const prompts = await promptDispatcher.dispatch(doses, startedAt)
      const alerts = await alertDispatcher.dispatch(doses, startedAt)
      const sms = await dispatchSms(startedAt)

      // Record what is now definitively late. This changes no alerting — that
      // has already happened — but it lets the day's list say so plainly.
      const overdue = doses
        .filter(
          (row) =>
            row.status === 'pending' &&
            startedAt >= graceDeadline(toDose(row), timing),
        )
        .map((row) => row.id)
      const missed = await repo.markMissed(overdue)

      // Supply warnings come after the time-critical work (it-5 D6), read their own set,
      // and can never abort the pass: a failure here is logged and counted.
      const lowStock = await dispatchLowStock(startedAt)

      // The weekly reports: after the refill warnings, before the purge.
      const missedReports = await reportIfDue(startedAt)

      // Deletions are not time-critical to the minute: after low stock, before the top-up.
      const retention = await purgeIfDue(startedAt)
      const smsLedger = await cleanSmsLedgerIfDue(startedAt)

      // After the time-critical work, so a slow top-up never delays an alert.
      const toppedUp = await topUpIfDue(startedAt)

      const finishedAt = clock()
      lastResult = {
        startedAt: startedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        examined: doses.length,
        prompts,
        alerts,
        sms,
        lowStock,
        missedReports,
        purges: retention?.purges ?? null,
        purgeWarnings: retention?.purgeWarnings ?? null,
        smsLedger,
        missed,
        toppedUp,
      }

      if (prompts.sent || alerts.sent || lowStock.sent || missed) {
        logger.info(
          `[scheduler] examined ${doses.length}, prompts ${prompts.sent}, ` +
            `alerts ${alerts.sent} (${alerts.escalated} escalated), ` +
            `refill warnings ${lowStock.sent}, missed ${missed}`,
        )
      }

      return lastResult
    } catch (error) {
      // A failed pass must not kill the scheduler. The next tick tries again,
      // and nothing has been lost: no dispatch is claimed unless it succeeds.
      logger.error(`[scheduler] pass failed: ${error.message}`)
      lastResult = { startedAt: startedAt.toISOString(), error: error.message }
      return lastResult
    } finally {
      running = false
    }
  }

  return {
    runOnce,
    start(cronExpression) {
      if (task) return task
      task = cron.schedule(cronExpression, () => void runOnce())
      logger.info(`[scheduler] started on "${cronExpression}"`)
      return task
    },
    stop() {
      task?.stop()
      task = null
    },
    /** Exposed by the health endpoint so a stalled sweep is visible. */
    status: () => ({ running, lastResult }),
  }
}

function toDose(row) {
  return {
    id: row.id,
    status: row.status,
    scheduledFor: row.scheduled_for,
    windowEndsAt: row.window_ends_at,
    priority: row.priority,
  }
}

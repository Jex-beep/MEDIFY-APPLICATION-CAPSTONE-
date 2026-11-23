/** Finished text records deleted per call; a full batch means more may be due. */
export const LEDGER_BATCH = 1000
/** Batches per run at most, so one run stays short; the rest wait for the next hour. */
export const MAX_LEDGER_BATCHES = 5

/**
 * Deletes finished text-message records older than the retention setting (it-16 D4; RA 10173
 * s. 11, p. 122). The database decides what is old enough and never touches a text that is
 * still queued or being sent. Logs a count only: never a number, a name or a text.
 */
export function createSmsLedgerCleaner({ repo, logger = console }) {
  return {
    async run(now) {
      let deleted = 0
      let failed = 0
      for (let batch = 0; batch < MAX_LEDGER_BATCHES; batch += 1) {
        let count
        try {
          count = await repo.purgeOldSmsMessages(now, LEDGER_BATCH)
        } catch (error) {
          logger.error(`[sms-ledger] clean-up failed: ${error.message}`)
          failed = 1
          break
        }
        const n = Number.isInteger(count) && count > 0 ? count : 0
        deleted += n
        if (n < LEDGER_BATCH) break
      }
      if (deleted) logger.info(`[sms-ledger] deleted ${deleted} finished text records`)
      return { deleted, failed }
    },
  }
}

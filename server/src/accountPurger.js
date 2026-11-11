/** Accounts asked for per batch; a full batch means more may be due. */
export const PURGE_BATCH = 25
/** Batches per run at most, so one run stays short; the rest wait for the next run. */
export const MAX_PURGE_BATCHES = 8

/**
 * Erases accounts whose 30-day deletion period has passed (FR-05, NFR-21; it-7 D7).
 *
 * The database does the work: purge_account() locks the account, re-checks that it is still
 * due, tells everyone it was paired with (FR-06), and deletes the auth user so every owned row
 * goes by cascade. Each account is its own call and its own transaction, so one failure never
 * blocks the others, and a second call for the same account answers 'gone'.
 *
 * Logs counts only: never an account id, a name or a number (the person is being erased).
 */
export function createAccountPurger({ repo, logger = console }) {
  async function purgeOne(id, now) {
    try {
      const result = await repo.purgeAccount(id, now)
      // 'gone', 'not_due' and 'admin' (an administrator is never purged) are skipped.
      return result?.purged === true ? 'purged' : 'skipped'
    } catch {
      return 'failed'
    }
  }

  /** One batch; returns its outcomes and whether it came back full. */
  async function runBatch(now) {
    const ids = await repo.findDuePurges(now, PURGE_BATCH)
    const outcomes = []
    for (const id of ids) outcomes.push(await purgeOne(id, now))
    return { outcomes, isFull: ids.length === PURGE_BATCH }
  }

  return {
    async run(now) {
      const counts = { purged: 0, skipped: 0, failed: 0 }
      for (let batch = 0; batch < MAX_PURGE_BATCHES; batch += 1) {
        const { outcomes, isFull } = await runBatch(now)
        for (const outcome of outcomes) counts[outcome] += 1
        // A batch with nothing erased would only find the same accounts again.
        if (!isFull || !outcomes.includes('purged')) break
      }
      if (counts.purged || counts.failed) {
        logger.info(
          `[purge] erased ${counts.purged} account(s), skipped ${counts.skipped}, failed ${counts.failed}`,
        )
      }
      return counts
    },
  }
}

/** Accounts asked for per batch; a full batch means more may be due. */
export const PURGE_BATCH = 25
/** Batches per run at most, so one run stays short; the rest wait for the next run. */
export const MAX_PURGE_BATCHES = 8

/**
 * Erases accounts whose time is up, for either of two reasons:
 *   - a deletion request whose 30-day period has passed (FR-05, NFR-21; it-7 D7);
 *   - a year deactivated, with a warning accepted at least 30 days ago (FR-05a; it-12 D6).
 *
 * The database does the work and makes every decision: each purge function locks the account,
 * re-checks that it is still due, tells everyone it was paired with (FR-06), and deletes the
 * auth user so every owned row goes by cascade. Each account is its own call and its own
 * transaction, so one failure never blocks the others, and a second call answers 'gone'.
 *
 * Logs counts only: never an account id, a name or a number (the person is being erased).
 */
export function createAccountPurger({ repo, logger = console }) {
  const deletionRequests = {
    find: (now) => repo.findDuePurges(now, PURGE_BATCH),
    purge: (id, now) => repo.purgeAccount(id, now),
  }
  const longDeactivated = {
    find: (now) => repo.findDueDeactivatedPurges(now, PURGE_BATCH),
    purge: (id, now) => repo.purgeDeactivatedAccount(id, now),
  }

  async function purgeOne(source, id, now) {
    try {
      const result = await source.purge(id, now)
      // 'gone', 'not_due' and 'admin' (an administrator is never purged) are skipped.
      return result?.purged === true ? 'purged' : 'skipped'
    } catch {
      return 'failed'
    }
  }

  /** One batch; returns its outcomes and whether it came back full. */
  async function runBatch(source, now) {
    const ids = await source.find(now)
    const outcomes = []
    for (const id of ids) outcomes.push(await purgeOne(source, id, now))
    return { outcomes, isFull: ids.length === PURGE_BATCH }
  }

  async function runSource(source, now, counts) {
    for (let batch = 0; batch < MAX_PURGE_BATCHES; batch += 1) {
      const { outcomes, isFull } = await runBatch(source, now)
      for (const outcome of outcomes) counts[outcome] += 1
      // A batch with nothing erased would only find the same accounts again.
      if (!isFull || !outcomes.includes('purged')) break
    }
  }

  return {
    async run(now) {
      const counts = { purged: 0, skipped: 0, failed: 0 }
      await runSource(deletionRequests, now, counts)
      await runSource(longDeactivated, now, counts)
      if (counts.purged || counts.failed) {
        logger.info(
          `[purge] erased ${counts.purged} account(s), skipped ${counts.skipped}, failed ${counts.failed}`,
        )
      }
      return counts
    },
  }
}

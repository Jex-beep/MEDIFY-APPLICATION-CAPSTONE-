import { describe, expect, test } from 'vitest'

import { createAccountPurger, MAX_PURGE_BATCHES, PURGE_BATCH } from './accountPurger.js'
import { createFakeRepo } from './test/fakes.js'

const NOW = new Date('2027-12-20T02:00:00.000Z')
const silent = { info: () => {}, warn: () => {}, error: () => {} }

describe('the account purger: a year deactivated (it-12 D6, FR-05a)', () => {
  test('purges each kind through its own database function, deletion requests first', async () => {
    const repo = createFakeRepo({ duePurges: ['del-1'], dueDeactivatedPurges: ['old-1', 'old-2'] })

    const result = await createAccountPurger({ repo, logger: silent }).run(NOW)

    expect(result).toEqual({ purged: 3, skipped: 0, failed: 0 })
    expect(repo.calls.purgeCalls).toEqual([{ id: 'del-1', now: NOW }])
    expect(repo.calls.deactivatedPurgeCalls).toEqual([
      { id: 'old-1', now: NOW },
      { id: 'old-2', now: NOW },
    ])
    expect(repo.calls.findDeactivatedPurgeCalls).toEqual([{ now: NOW, limit: PURGE_BATCH }])
  })

  test('a deactivated account is never sent to the deletion purge, nor the other way round', async () => {
    const repo = createFakeRepo({ duePurges: ['del-1'], dueDeactivatedPurges: ['old-1'] })
    await createAccountPurger({ repo, logger: silent }).run(NOW)

    expect(repo.calls.purgeCalls.map((c) => c.id)).not.toContain('old-1')
    expect(repo.calls.deactivatedPurgeCalls.map((c) => c.id)).not.toContain('del-1')
  })

  test("'not_due' (the person reactivated first), 'gone' and 'admin' are skipped", async () => {
    const answers = {
      a: { purged: false, reason: 'not_due' },
      b: { purged: false, reason: 'gone' },
      c: { purged: false, reason: 'admin' },
    }
    const repo = createFakeRepo({ dueDeactivatedPurges: ['a', 'b', 'c'], purgeDeactivated: (id) => answers[id] })

    expect(await createAccountPurger({ repo, logger: silent }).run(NOW)).toEqual({ purged: 0, skipped: 3, failed: 0 })
  })

  test('one failure is counted and the rest are still purged', async () => {
    const repo = createFakeRepo({
      dueDeactivatedPurges: ['a', 'b'],
      purgeDeactivated: (id) => {
        if (id === 'a') throw new Error('deadlock detected')
        return { purged: true, notified: 0 }
      },
    })
    expect(await createAccountPurger({ repo, logger: silent }).run(NOW)).toEqual({ purged: 1, skipped: 0, failed: 1 })
  })

  test('a failed deletion purge does not stop the deactivated purge', async () => {
    const repo = createFakeRepo({
      duePurges: ['del-1'],
      purge: () => {
        throw new Error('boom')
      },
      dueDeactivatedPurges: ['old-1'],
    })
    expect(await createAccountPurger({ repo, logger: silent }).run(NOW)).toEqual({ purged: 1, skipped: 0, failed: 1 })
  })

  test('asks again while a batch comes back full, up to the cap', async () => {
    const full = Array.from({ length: PURGE_BATCH }, (_, i) => `old-${i}`)
    const repo = createFakeRepo({ dueDeactivatedPurges: full })
    await createAccountPurger({ repo, logger: silent }).run(NOW)
    expect(repo.calls.findDeactivatedPurgeCalls).toHaveLength(MAX_PURGE_BATCHES)
  })
})

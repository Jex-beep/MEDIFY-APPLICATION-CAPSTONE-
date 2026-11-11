import { describe, expect, test } from 'vitest'

import { createAccountPurger, MAX_PURGE_BATCHES, PURGE_BATCH } from './accountPurger.js'
import { createFakeRepo } from './test/fakes.js'

const NOW = new Date('2026-12-15T02:00:00.000Z')

function recordingLogger() {
  const lines = []
  const log = (line) => lines.push(line)
  return { lines, logger: { info: log, warn: log, error: log } }
}

describe('the account purger (it-7 D7)', () => {
  test('purges every due account, passing the run time', async () => {
    const repo = createFakeRepo({ duePurges: ['acct-a', 'acct-b'] })
    const purger = createAccountPurger({ repo, logger: recordingLogger().logger })

    const result = await purger.run(NOW)

    expect(result).toEqual({ purged: 2, skipped: 0, failed: 0 })
    expect(repo.calls.purgeCalls).toEqual([
      { id: 'acct-a', now: NOW },
      { id: 'acct-b', now: NOW },
    ])
    expect(repo.calls.findPurgeCalls).toEqual([{ now: NOW, limit: PURGE_BATCH }])
  })

  test('one failure is counted and the rest are still purged', async () => {
    const repo = createFakeRepo({
      duePurges: ['acct-a', 'acct-b', 'acct-c'],
      purge: (id) => {
        if (id === 'acct-b') throw new Error('deadlock detected')
        return { purged: true, notified: 1 }
      },
    })
    const result = await createAccountPurger({ repo, logger: recordingLogger().logger }).run(NOW)

    expect(result).toEqual({ purged: 2, skipped: 0, failed: 1 })
    expect(repo.calls.purgeCalls.map((c) => c.id)).toEqual(['acct-a', 'acct-b', 'acct-c'])
  })

  test("'gone', 'not_due' and 'admin' are skipped", async () => {
    const answers = {
      a: { purged: false, reason: 'gone' },
      b: { purged: false, reason: 'not_due' },
      c: { purged: false, reason: 'admin' },
    }
    const repo = createFakeRepo({ duePurges: ['a', 'b', 'c'], purge: (id) => answers[id] })

    const result = await createAccountPurger({ repo, logger: recordingLogger().logger }).run(NOW)

    expect(result).toEqual({ purged: 0, skipped: 3, failed: 0 })
  })

  test('asks again while a batch comes back full, up to the cap', async () => {
    const full = Array.from({ length: PURGE_BATCH }, (_, i) => `acct-${i}`)
    const repo = createFakeRepo({ duePurges: full })
    const result = await createAccountPurger({ repo, logger: recordingLogger().logger }).run(NOW)
    expect(repo.calls.findPurgeCalls).toHaveLength(MAX_PURGE_BATCHES)
    expect(result.purged).toBe(PURGE_BATCH * MAX_PURGE_BATCHES)
  })

  test('a full batch with nothing erased is not asked for again', async () => {
    const full = Array.from({ length: PURGE_BATCH }, (_, i) => `acct-${i}`)
    const repo = createFakeRepo({ duePurges: full, purge: () => ({ purged: false, reason: 'gone' }) })
    await createAccountPurger({ repo, logger: recordingLogger().logger }).run(NOW)
    expect(repo.calls.findPurgeCalls).toHaveLength(1)
  })

  test('logs counts only, never an account id', async () => {
    const id = '0f4c2a8e-1111-4222-8333-444455556666'
    const repo = createFakeRepo({ duePurges: [id, 'x'], purge: (a) => { if (a === 'x') throw new Error(`boom ${id}`); return { purged: true } } })
    const { lines, logger } = recordingLogger()

    await createAccountPurger({ repo, logger }).run(NOW)

    expect(lines).toHaveLength(1)
    expect(lines.join('\n')).not.toContain(id)
    expect(lines[0]).toContain('erased 1 account(s)')
  })

  test('nothing due logs nothing', async () => {
    const { lines, logger } = recordingLogger()
    const result = await createAccountPurger({ repo: createFakeRepo(), logger }).run(NOW)
    expect(result).toEqual({ purged: 0, skipped: 0, failed: 0 })
    expect(lines).toEqual([])
  })
})

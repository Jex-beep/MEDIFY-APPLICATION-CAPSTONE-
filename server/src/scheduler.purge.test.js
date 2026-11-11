import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import { createScheduler } from './scheduler.js'
import { createFakeRepo, makeSchedulerRow, silentLogger } from './test/fakes.js'

const DUE = new Date('2026-09-14T08:00:00.000Z')
const at = (minutes) => new Date(DUE.getTime() + minutes * 60_000)

describe('the account purge in the pass (it-7 D7)', () => {
  function withPurger(run, { clockAt } = {}) {
    const order = []
    const repo = createFakeRepo({ doses: [makeSchedulerRow()] })
    const topUp = repo.topUpDoseEvents
    repo.topUpDoseEvents = async () => {
      order.push('topUp')
      return topUp()
    }
    let now = clockAt ?? at(20)
    const scheduler = createScheduler({
      repo,
      timing: DEFAULT_TIMING,
      promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
      alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
      lowStockDispatcher: {
        dispatch: async () => {
          order.push('lowStock')
          return { sent: 0, deferred: 0, failed: 0 }
        },
      },
      accountPurger: {
        run: async (time) => {
          order.push('purge')
          return run(time)
        },
      },
      logger: silentLogger,
      clock: () => now,
    })
    return { scheduler, order, setNow: (t) => { now = t } }
  }

  test('runs after the refill warnings and before the top-up, and reports its counts', async () => {
    const { scheduler, order } = withPurger(async () => ({ purged: 1, skipped: 0, failed: 0 }))
    const result = await scheduler.runOnce()
    expect(order).toEqual(['lowStock', 'purge', 'topUp'])
    expect(result.purges).toEqual({ purged: 1, skipped: 0, failed: 0 })
  })

  test('runs at most hourly; the first pass runs it', async () => {
    const run = vi.fn().mockResolvedValue({ purged: 0, skipped: 0, failed: 0 })
    const { scheduler, setNow } = withPurger(run)
    await scheduler.runOnce()
    setNow(at(50))
    const second = await scheduler.runOnce()
    expect(run).toHaveBeenCalledOnce()
    expect(second.purges).toBeNull()
    setNow(at(20 + 61))
    await scheduler.runOnce()
    expect(run).toHaveBeenCalledTimes(2)
  })

  test('a purger error never fails the pass, and is retried on the next pass', async () => {
    const run = vi.fn().mockRejectedValueOnce(new Error('db down')).mockResolvedValue({ purged: 1, skipped: 0, failed: 0 })
    const { scheduler, setNow } = withPurger(run)
    const first = await scheduler.runOnce()
    expect(first.error).toBeUndefined()
    expect(first.purges).toEqual({ purged: 0, skipped: 0, failed: 1 })
    setNow(at(21))
    const second = await scheduler.runOnce()
    expect(second.purges.purged).toBe(1)
  })

  test('a scheduler without a purger reports none', async () => {
    const scheduler = createScheduler({
      repo: createFakeRepo({ doses: [makeSchedulerRow()] }),
      timing: DEFAULT_TIMING,
      promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
      alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
      logger: silentLogger,
      clock: () => at(20),
    })
    expect((await scheduler.runOnce()).purges).toBeNull()
  })
})

import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import { REPORT_INTERVAL_MS, createScheduler } from './scheduler.js'
import { createFakeRepo, makeSchedulerRow, silentLogger } from './test/fakes.js'

const START = new Date('2026-09-21T00:00:00.000Z')
const at = (minutes) => new Date(START.getTime() + minutes * 60_000)

const NONE = { considered: 0, compiled: 0, notified: 0, inAppOnly: 0, empty: 0, waiting: 0, skipped: 0, failed: 0, pushFailed: 0 }

function build({ report }) {
  const order = []
  let now = at(0)
  const scheduler = createScheduler({
    repo: createFakeRepo({ doses: [makeSchedulerRow()] }),
    timing: DEFAULT_TIMING,
    promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
    alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
    lowStockDispatcher: {
      dispatch: async () => {
        order.push('lowStock')
        return { sent: 0, deferred: 0, failed: 0 }
      },
    },
    missedReporter: {
      run: async (time) => {
        order.push('report')
        return report(time)
      },
    },
    accountPurger: {
      run: async () => {
        order.push('purge')
        return { purged: 0, skipped: 0, failed: 0 }
      },
    },
    logger: silentLogger,
    clock: () => now,
  })
  return { scheduler, order, setNow: (t) => { now = t } }
}

describe('the weekly missed-dose report in the pass (it-14 D6)', () => {
  test('runs after the refill warnings and before the purge, and is reported', async () => {
    const { scheduler, order } = build({ report: async () => ({ ...NONE, compiled: 2 }) })
    const result = await scheduler.runOnce()
    expect(order).toEqual(['lowStock', 'report', 'purge'])
    expect(result.missedReports).toMatchObject({ compiled: 2 })
  })

  test('at most every 15 minutes', async () => {
    const report = vi.fn().mockResolvedValue(NONE)
    const { scheduler, setNow } = build({ report })
    await scheduler.runOnce()
    setNow(at(14))
    const second = await scheduler.runOnce()
    expect(report).toHaveBeenCalledOnce()
    expect(second.missedReports).toBeNull()
    setNow(new Date(START.getTime() + REPORT_INTERVAL_MS))
    await scheduler.runOnce()
    expect(report).toHaveBeenCalledTimes(2)
  })

  test('a failure never fails the pass or stops the purge, and is tried again next pass', async () => {
    const report = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(NONE)
    const { scheduler, order, setNow } = build({ report })
    const result = await scheduler.runOnce()
    expect(result.error).toBeUndefined()
    expect(result.missedReports).toMatchObject({ failed: 1 })
    expect(order).toContain('purge')
    setNow(at(1))
    await scheduler.runOnce()
    expect(report).toHaveBeenCalledTimes(2)
  })

  test('without a reporter the pass is unchanged', async () => {
    const scheduler = createScheduler({
      repo: createFakeRepo({ doses: [] }),
      timing: DEFAULT_TIMING,
      promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
      alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
      logger: silentLogger,
    })
    const result = await scheduler.runOnce()
    expect(result.missedReports).toBeNull()
  })
})

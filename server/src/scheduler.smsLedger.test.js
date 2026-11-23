import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import { createScheduler } from './scheduler.js'
import { createFakeRepo, makeSchedulerRow, silentLogger } from './test/fakes.js'

const START = new Date('2027-03-01T02:00:00.000Z')
const at = (minutes) => new Date(START.getTime() + minutes * 60_000)

function build(smsLedgerCleaner) {
  const order = []
  let now = at(0)
  const scheduler = createScheduler({
    repo: createFakeRepo({ doses: [makeSchedulerRow()] }),
    timing: DEFAULT_TIMING,
    promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
    alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
    accountPurger: {
      run: async () => {
        order.push('purge')
        return { purged: 0, skipped: 0, failed: 0 }
      },
    },
    smsLedgerCleaner: smsLedgerCleaner && {
      run: async (time) => {
        order.push('ledger')
        return smsLedgerCleaner(time)
      },
    },
    logger: silentLogger,
    clock: () => now,
  })
  return { scheduler, order, setNow: (t) => { now = t } }
}

describe('the text-message record clean-up in the pass (it-16 D4)', () => {
  test('runs after the account purge and is reported', async () => {
    const { scheduler, order } = build(async () => ({ deleted: 4, failed: 0 }))
    const result = await scheduler.runOnce()
    expect(order).toEqual(['purge', 'ledger'])
    expect(result.smsLedger).toEqual({ deleted: 4, failed: 0 })
  })

  test('at most hourly', async () => {
    const clean = vi.fn().mockResolvedValue({ deleted: 0, failed: 0 })
    const { scheduler, setNow } = build(clean)
    await scheduler.runOnce()
    setNow(at(30))
    expect((await scheduler.runOnce()).smsLedger).toBeNull()
    setNow(at(61))
    await scheduler.runOnce()
    expect(clean).toHaveBeenCalledTimes(2)
  })

  test('a failure never stops the pass and is retried next time', async () => {
    const clean = vi.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue({ deleted: 1, failed: 0 })
    const { scheduler, setNow } = build(clean)
    const first = await scheduler.runOnce()
    expect(first.error).toBeUndefined()
    expect(first.smsLedger).toEqual({ deleted: 0, failed: 1 })
    setNow(at(1))
    expect((await scheduler.runOnce()).smsLedger).toEqual({ deleted: 1, failed: 0 })
  })

  test('without a cleaner the pass reports null', async () => {
    const { scheduler } = build(null)
    expect((await scheduler.runOnce()).smsLedger).toBeNull()
  })
})

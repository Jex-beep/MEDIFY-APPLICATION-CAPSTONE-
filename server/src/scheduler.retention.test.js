import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import { readEnv } from './config/env.js'
import { createScheduler } from './scheduler.js'
import { createFakeRepo, makeSchedulerRow, silentLogger } from './test/fakes.js'

const START = new Date('2027-11-15T02:00:00.000Z')
const at = (minutes) => new Date(START.getTime() + minutes * 60_000)

const NO_PURGES = { purged: 0, skipped: 0, failed: 0 }
const NO_WARNINGS = { sent: 0, held: 0, skipped: 0, failed: 0 }

function build({ warn, purge = async () => NO_PURGES }) {
  const order = []
  let now = at(0)
  const scheduler = createScheduler({
    repo: createFakeRepo({ doses: [makeSchedulerRow()] }),
    timing: DEFAULT_TIMING,
    promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
    alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
    accountPurger: {
      run: async (time) => {
        order.push('purge')
        return purge(time)
      },
    },
    purgeWarner: {
      run: async (time) => {
        order.push('warn')
        return warn(time)
      },
    },
    logger: silentLogger,
    clock: () => now,
  })
  return { scheduler, order, setNow: (t) => { now = t } }
}

describe('the purge warnings in the pass (it-12 D8, FR-05a)', () => {
  test('warnings go out before the purge, and both are reported', async () => {
    const { scheduler, order } = build({ warn: async () => ({ ...NO_WARNINGS, sent: 2 }) })

    const result = await scheduler.runOnce()

    expect(order).toEqual(['warn', 'purge'])
    expect(result.purgeWarnings).toEqual({ sent: 2, held: 0, skipped: 0, failed: 0 })
    expect(result.purges).toEqual(NO_PURGES)
  })

  test('at most hourly, together with the purge', async () => {
    const warn = vi.fn().mockResolvedValue(NO_WARNINGS)
    const { scheduler, setNow } = build({ warn })
    await scheduler.runOnce()
    setNow(at(30))
    const second = await scheduler.runOnce()
    expect(warn).toHaveBeenCalledOnce()
    expect(second.purgeWarnings).toBeNull()
    expect(second.purges).toBeNull()
    setNow(at(61))
    await scheduler.runOnce()
    expect(warn).toHaveBeenCalledTimes(2)
  })

  test('a warner error never fails the pass or stops the purge', async () => {
    const purge = vi.fn().mockResolvedValue({ purged: 1, skipped: 0, failed: 0 })
    const { scheduler } = build({ warn: async () => { throw new Error('gateway down') }, purge })

    const result = await scheduler.runOnce()

    expect(result.error).toBeUndefined()
    expect(result.purgeWarnings).toEqual({ sent: 0, held: 0, skipped: 0, failed: 1 })
    expect(result.purges.purged).toBe(1)
  })

  test('a purger error still reports the warnings', async () => {
    const { scheduler } = build({
      warn: async () => ({ ...NO_WARNINGS, sent: 1 }),
      purge: async () => { throw new Error('db down') },
    })
    const result = await scheduler.runOnce()
    expect(result.purgeWarnings.sent).toBe(1)
    expect(result.purges).toEqual({ purged: 0, skipped: 0, failed: 1 })
  })
})

describe('the SMS settings (it-12 D7)', () => {
  const base = { SUPABASE_URL: 'http://x', SUPABASE_SERVICE_ROLE_KEY: 'k' }

  test('by default the log driver, which counts nothing as sent', () => {
    const { env } = readEnv(base)
    expect(env.smsDriver).toBe('log')
    expect(env.smsLogCountsAsSent).toBe(false)
  })

  test('only the exact word "true" switches local testing on', () => {
    expect(readEnv({ ...base, SMS_LOG_COUNTS_AS_SENT: 'true' }).env.smsLogCountsAsSent).toBe(true)
    for (const value of ['TRUE', '1', 'yes', '', ' true']) {
      expect(readEnv({ ...base, SMS_LOG_COUNTS_AS_SENT: value }).env.smsLogCountsAsSent).toBe(false)
    }
  })
})

import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import { createScheduler } from './scheduler.js'
import { createFakeRepo, makeSchedulerRow, silentLogger } from './test/fakes.js'

const START = new Date('2026-11-20T02:00:00.000Z')

function build({ sms }) {
  const order = []
  const repo = createFakeRepo({ doses: [makeSchedulerRow()] })
  const markMissed = repo.markMissed
  repo.markMissed = async (ids) => {
    order.push('missed')
    return markMissed(ids)
  }
  const scheduler = createScheduler({
    repo,
    timing: DEFAULT_TIMING,
    promptDispatcher: { dispatch: async () => (order.push('prompts'), { sent: 0, failed: 0 }) },
    alertDispatcher: { dispatch: async () => (order.push('alerts'), { sent: 0, escalated: 0, failed: 0 }) },
    smsDispatcher: sms && {
      dispatch: async (now) => {
        order.push('sms')
        return sms(now)
      },
    },
    logger: silentLogger,
    clock: () => START,
  })
  return { scheduler, order }
}

describe('text messages in the pass (it-13 D8)', () => {
  test('texts go right after prompts and alerts are claimed, before anything else', async () => {
    const sms = vi.fn().mockResolvedValue({ claimed: 2, accepted: 2, notAccepted: 0, errors: 0 })
    const { scheduler, order } = build({ sms })

    const result = await scheduler.runOnce()

    expect(order).toEqual(['prompts', 'alerts', 'sms', 'missed'])
    expect(sms).toHaveBeenCalledWith(START)
    expect(result.sms).toEqual({ claimed: 2, accepted: 2, notAccepted: 0, errors: 0 })
  })

  test('a failure in the texts is logged and never stops the pass', async () => {
    const { scheduler, order } = build({ sms: async () => { throw new Error('db down') } })

    const result = await scheduler.runOnce()

    expect(order).toContain('missed')
    expect(result.error).toBeUndefined()
    expect(result.sms).toEqual({ claimed: 0, accepted: 0, notAccepted: 0, errors: 1 })
  })

  test('without a text dispatcher the pass runs as before', async () => {
    const { scheduler } = build({ sms: null })

    const result = await scheduler.runOnce()

    expect(result.sms).toBeNull()
    expect(result.error).toBeUndefined()
  })
})

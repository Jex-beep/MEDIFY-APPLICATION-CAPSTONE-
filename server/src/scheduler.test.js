import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import { createScheduler } from './scheduler.js'
import { createFakeRepo, makeSchedulerRow, silentLogger } from './test/fakes.js'

const DUE = new Date('2026-09-14T08:00:00.000Z')
const at = (minutes) => new Date(DUE.getTime() + minutes * 60_000)

function setup({ rows = [makeSchedulerRow()], now = at(20), repo } = {}) {
  const actualRepo = repo ?? createFakeRepo({ doses: rows })
  const prompts = { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) }
  const alerts = {
    dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }),
  }

  const scheduler = createScheduler({
    repo: actualRepo,
    timing: DEFAULT_TIMING,
    promptDispatcher: prompts,
    alertDispatcher: alerts,
    logger: silentLogger,
    clock: () => now,
  })

  return { scheduler, prompts, alerts, repo: actualRepo }
}

describe('a scheduler pass', () => {
  test('prompts and alerts are both evaluated against the same set of doses', async () => {
    // One read per pass. If the two dispatchers queried separately they could
    // disagree about a dose confirmed between the two reads.
    const rows = [makeSchedulerRow()]
    const { scheduler, prompts, alerts } = setup({ rows })

    await scheduler.runOnce()

    expect(prompts.dispatch).toHaveBeenCalledOnce()
    expect(alerts.dispatch).toHaveBeenCalledOnce()
    expect(prompts.dispatch.mock.calls[0][0]).toBe(alerts.dispatch.mock.calls[0][0])
  })

  test('reports what it examined', async () => {
    const rows = [makeSchedulerRow({ id: 'a' }), makeSchedulerRow({ id: 'b' })]
    const { scheduler } = setup({ rows })

    const result = await scheduler.runOnce()

    expect(result.examined).toBe(2)
  })
})

describe('marking doses missed', () => {
  test('a pending dose past its grace period is recorded as missed', async () => {
    const { scheduler, repo } = setup({ now: at(20) })

    await scheduler.runOnce()

    expect(repo.calls.missed).toEqual(['dose-1'])
  })

  test('a dose still inside its grace period is left alone', async () => {
    const { scheduler, repo } = setup({ now: at(10) })

    await scheduler.runOnce()

    expect(repo.calls.missed).toEqual([])
  })

  test('a confirmed dose is never marked missed', async () => {
    const rows = [makeSchedulerRow({ status: 'confirmed' })]
    const { scheduler, repo } = setup({ rows, now: at(600) })

    await scheduler.runOnce()

    expect(repo.calls.missed).toEqual([])
  })

  test('a dose already marked missed is not marked again', async () => {
    const rows = [makeSchedulerRow({ status: 'missed' })]
    const { scheduler, repo } = setup({ rows, now: at(600) })

    await scheduler.runOnce()

    expect(repo.calls.missed).toEqual([])
  })
})

describe('resilience', () => {
  test('a failing pass is reported and does not throw', async () => {
    // A pass that threw would take the cron down with it, and the system would
    // stop alerting entirely — silently.
    const repo = createFakeRepo()
    repo.findDueDoses = async () => {
      throw new Error('database unreachable')
    }
    const { scheduler } = setup({ repo })

    const result = await scheduler.runOnce()

    expect(result.error).toMatch(/database unreachable/)
  })

  test('the scheduler still works on the pass after a failure', async () => {
    let attempt = 0
    const repo = createFakeRepo({ doses: [makeSchedulerRow()] })
    const original = repo.findDueDoses
    repo.findDueDoses = async (...args) => {
      attempt += 1
      if (attempt === 1) throw new Error('transient')
      return original(...args)
    }
    const { scheduler } = setup({ repo })

    await scheduler.runOnce()
    const second = await scheduler.runOnce()

    expect(second.error).toBeUndefined()
    expect(second.examined).toBe(1)
  })

  test('overlapping passes are dropped rather than allowed to stack', async () => {
    // A slow database would otherwise let each minute's tick pile onto the
    // last until they contend with each other.
    const repo = createFakeRepo({ doses: [] })
    let release
    repo.findDueDoses = () =>
      new Promise((resolve) => {
        release = () => resolve([])
      })
    const { scheduler } = setup({ repo })

    const first = scheduler.runOnce()
    const second = await scheduler.runOnce()

    expect(second.skipped).toBe(true)
    release()
    await first
  })

  test('status reports the last pass', async () => {
    const { scheduler } = setup()

    await scheduler.runOnce()

    expect(scheduler.status().lastResult.examined).toBe(1)
    expect(scheduler.status().running).toBe(false)
  })
})

describe('topping up the dose horizon (C7)', () => {
  test('runs on the first pass and then at most once an hour', async () => {
    let now = at(0)
    const repo = createFakeRepo({ doses: [] })
    const scheduler = createScheduler({
      repo,
      timing: DEFAULT_TIMING,
      promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
      alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
      logger: silentLogger,
      clock: () => now,
    })

    await scheduler.runOnce()
    now = at(30)
    await scheduler.runOnce()
    expect(repo.calls.topUps).toHaveLength(1)

    now = at(61)
    await scheduler.runOnce()
    expect(repo.calls.topUps).toHaveLength(2)
  })

  test('a failed top-up is logged, does not stop the pass, and is retried next pass', async () => {
    const repo = createFakeRepo({ doses: [makeSchedulerRow()] })
    let attempts = 0
    repo.topUpDoseEvents = async () => {
      attempts += 1
      if (attempts === 1) throw new Error('rpc failed')
      return 3
    }
    const logger = { ...silentLogger, error: vi.fn() }
    const scheduler = createScheduler({
      repo,
      timing: DEFAULT_TIMING,
      promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
      alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
      logger,
      clock: () => at(20),
    })

    const first = await scheduler.runOnce()
    const second = await scheduler.runOnce()

    expect(first.examined).toBe(1)
    expect(logger.error).toHaveBeenCalledWith(expect.stringMatching(/top-up failed/))
    expect(second.toppedUp).toBe(3)
  })
})

describe('refill warnings in the pass (it-5 D6)', () => {
  function withLowStock(lowStockDispatcher, repo = createFakeRepo({ doses: [makeSchedulerRow()] })) {
    const order = []
    const markMissed = repo.markMissed
    repo.markMissed = async (ids) => {
      order.push('markMissed')
      return markMissed(ids)
    }
    const scheduler = createScheduler({
      repo,
      timing: DEFAULT_TIMING,
      promptDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, failed: 0 }) },
      alertDispatcher: { dispatch: vi.fn().mockResolvedValue({ sent: 0, escalated: 0, failed: 0 }) },
      lowStockDispatcher: {
        dispatch: async (now) => {
          order.push('lowStock')
          return lowStockDispatcher(now)
        },
      },
      logger: silentLogger,
      clock: () => at(20),
    })
    return { scheduler, repo, order }
  }

  test('markMissed runs before the refill warnings', async () => {
    const { scheduler, order } = withLowStock(async () => ({ sent: 1, deferred: 0, failed: 0 }))
    const result = await scheduler.runOnce()
    expect(order).toEqual(['markMissed', 'lowStock'])
    expect(result.lowStock.sent).toBe(1)
  })

  test('a refill-warning failure does not prevent markMissed or fail the pass', async () => {
    const { scheduler, repo } = withLowStock(async () => {
      throw new Error('boom')
    })
    const result = await scheduler.runOnce()
    expect(repo.calls.missed).toEqual(['dose-1'])
    expect(result.error).toBeUndefined()
    expect(result.lowStock.failed).toBe(1)
  })
})

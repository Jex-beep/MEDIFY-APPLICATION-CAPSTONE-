import { describe, expect, test } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import {
  buildLowStockPayload,
  createLowStockDispatcher,
  isWithinQuietHours,
} from './lowStockDispatcher.js'
import { createFakeRepo, createFakeTransport, silentLogger } from './test/fakes.js'

const T = DEFAULT_TIMING

/** 10:00 in Manila, inside the default 08:00–20:00 window. */
const DAYTIME = new Date('2026-09-14T02:00:00.000Z')
/** 03:00 in Manila. */
const NIGHT = new Date('2026-09-13T19:00:00.000Z')

function makeItem(overrides = {}) {
  return {
    medication_id: 'med-1',
    owner_id: 'rosa',
    medication_name: 'Metformin',
    remaining_units: 4,
    refill_threshold_days: 3,
    low_stock_notified_at: null,
    owner_timezone: 'Asia/Manila',
    doses_per_day: 2,
    days_remaining: 2,
    is_low_stock: true,
    is_tracked: true,
    ...overrides,
  }
}

function setup({ items = [makeItem()], devices = { rosa: [{ fcm_token: 'tok' }] }, claim, failWith } = {}) {
  const repo = createFakeRepo({ lowStock: items, devices, claim })
  const transport = createFakeTransport({ failWith })
  const dispatcher = createLowStockDispatcher({ repo, transport, timing: T, logger: silentLogger })
  return { repo, transport, dispatcher }
}

describe('isWithinQuietHours', () => {
  test('mid-morning is inside the window, the small hours are not', () => {
    expect(isWithinQuietHours(DAYTIME, 'Asia/Manila', 8, 20)).toBe(true)
    expect(isWithinQuietHours(NIGHT, 'Asia/Manila', 8, 20)).toBe(false)
  })

  test('the window is judged in the user’s zone, not the server’s', () => {
    const instant = new Date('2026-09-13T18:00:00.000Z')
    expect(isWithinQuietHours(instant, 'Asia/Manila', 8, 20)).toBe(false)
    expect(isWithinQuietHours(instant, 'Europe/London', 8, 20)).toBe(true)
  })

  test('the opening hour is included and the closing hour is not', () => {
    expect(isWithinQuietHours(new Date('2026-09-14T00:00:00.000Z'), 'Asia/Manila', 8, 20)).toBe(true)
    expect(isWithinQuietHours(new Date('2026-09-14T12:00:00.000Z'), 'Asia/Manila', 8, 20)).toBe(false)
  })

  test('a wrapping window and a missing timezone both work', () => {
    expect(isWithinQuietHours(NIGHT, 'Asia/Manila', 22, 6)).toBe(true)
    expect(() => isWithinQuietHours(DAYTIME, null, 8, 20)).not.toThrow()
  })
})

describe('dispatching a refill warning (it-5 D6)', () => {
  test('claimed with a device → pushed, with the mockup 175 copy', async () => {
    const { transport, dispatcher } = setup()
    const summary = await dispatcher.dispatch(DAYTIME)
    expect(summary).toMatchObject({ considered: 1, claimed: 1, pushed: 1, sent: 1, failed: 0 })
    expect(transport.sent[0].payload).toEqual({
      title: 'Metformin is running low',
      body: 'About 2 days left. Time to arrange a refill.',
      data: { kind: 'low_stock', medicationId: 'med-1' },
    })
  })

  test('claimed with no device → inAppOnly, never failed (C31)', async () => {
    const { transport, dispatcher } = setup({ devices: {} })
    const summary = await dispatcher.dispatch(DAYTIME)
    expect(summary).toMatchObject({ claimed: 1, inAppOnly: 1, failed: 0, pushFailed: 0, sent: 1 })
    expect(transport.sent).toHaveLength(0)
  })

  test('outside the window → deferred and never claimed', async () => {
    const { repo, dispatcher } = setup()
    const summary = await dispatcher.dispatch(NIGHT)
    expect(summary).toMatchObject({ deferred: 1, claimed: 0 })
    expect(repo.calls.claimCalls).toHaveLength(0)
  })

  test('the database says quiet_hours → deferred', async () => {
    const { dispatcher } = setup({ claim: () => ({ claimed: false, reason: 'quiet_hours' }) })
    expect(await dispatcher.dispatch(DAYTIME)).toMatchObject({ deferred: 1, claimed: 0 })
  })

  test.each(['not_low', 'already_notified', 'inactive', 'owner_inactive', 'not_found'])(
    'the database says %s → skipped, nothing pushed',
    async (reason) => {
      const { transport, dispatcher } = setup({ claim: () => ({ claimed: false, reason }) })
      expect(await dispatcher.dispatch(DAYTIME)).toMatchObject({ skipped: 1, claimed: 0, sent: 0 })
      expect(transport.sent).toHaveLength(0)
    },
  )

  test('a throwing claim fails that item only; the next is still processed', async () => {
    const claim = (id) => {
      if (id === 'a') throw new Error('deadlock')
      return { claimed: true, owner_id: 'rosa', payload: { medication_name: 'B', remaining_units: 1, days_remaining: 0.5, is_out: false } }
    }
    const { transport, dispatcher } = setup({
      items: [makeItem({ medication_id: 'a' }), makeItem({ medication_id: 'b' })],
      claim,
    })
    const summary = await dispatcher.dispatch(DAYTIME)
    expect(summary).toMatchObject({ considered: 2, failed: 1, claimed: 1, pushed: 1 })
    expect(transport.sent[0].payload.data.medicationId).toBe('b')
  })

  test('an unknown timezone fails that item only; the next is still claimed and pushed', async () => {
    const { repo, transport, dispatcher } = setup({
      items: [makeItem({ medication_id: 'bad', owner_timezone: 'Not/AZone' }), makeItem({ medication_id: 'good' })],
    })
    const summary = await dispatcher.dispatch(DAYTIME)
    expect(summary).toMatchObject({ considered: 2, failed: 1, claimed: 1, pushed: 1 })
    expect(repo.calls.claimCalls.map((c) => c.medicationId)).toEqual(['good'])
    expect(transport.sent[0].payload.data.medicationId).toBe('good')
  })

  test('midnight reads as hour 0 (h23), inside a window that wraps it', () => {
    const midnightManila = new Date('2026-09-13T16:00:00.000Z')
    expect(isWithinQuietHours(midnightManila, 'Asia/Manila', 22, 6)).toBe(true)
    expect(isWithinQuietHours(midnightManila, 'Asia/Manila', 1, 23)).toBe(false)
  })

  test('a throwing find returns the summary and never throws', async () => {
    const { repo, dispatcher } = setup()
    repo.findLowStockMedications = async () => {
      throw new Error('database unreachable')
    }
    await expect(dispatcher.dispatch(DAYTIME)).resolves.toMatchObject({ failed: 1, considered: 0 })
  })

  test('a push error → pushFailed, still claimed', async () => {
    const { dispatcher } = setup({ failWith: 'network unreachable' })
    expect(await dispatcher.dispatch(DAYTIME)).toMatchObject({ claimed: 1, pushFailed: 1, pushed: 0, failed: 0 })
  })

  test('repeated passes send exactly one warning', async () => {
    const { transport, dispatcher } = setup()
    await dispatcher.dispatch(DAYTIME)
    await dispatcher.dispatch(DAYTIME)
    expect(transport.sent).toHaveLength(1)
  })

  test('a row already stamped is not considered', async () => {
    const { repo, dispatcher } = setup({ items: [makeItem({ low_stock_notified_at: '2026-09-13T10:00:00Z' })] })
    expect(await dispatcher.dispatch(DAYTIME)).toMatchObject({ considered: 0 })
    expect(repo.calls.claimCalls).toHaveLength(0)
  })

  test('JS never writes to inventory: the repo has no inventory writer to call', async () => {
    const { repo, dispatcher } = setup()
    const writes = []
    const guarded = new Proxy(repo, {
      get(target, key) {
        if (typeof key === 'string' && /update|insert|write|inventory/i.test(key)) writes.push(key)
        return target[key]
      },
    })
    await createLowStockDispatcher({ repo: guarded, transport: createFakeTransport(), timing: T, logger: silentLogger }).dispatch(DAYTIME)
    await dispatcher.dispatch(DAYTIME)
    expect(writes).toEqual([])
  })
})

describe('buildLowStockPayload (mockup 175)', () => {
  const p = (overrides) => ({ medication_name: 'Metformin', medication_id: 'm', remaining_units: 4, days_remaining: 2, is_out: false, ...overrides })

  test.each([
    [3.4, 'About 3 days left. Time to arrange a refill.'],
    [1.5, 'About 1 day left. Time to arrange a refill.'],
    [0.5, 'Less than a day left. Time to arrange a refill.'],
    [null, 'Time to arrange a refill.'],
  ])('%s days → %s', (days, body) => {
    const payload = buildLowStockPayload(p({ days_remaining: days }))
    expect(payload.title).toBe('Metformin is running low')
    expect(payload.body).toBe(body)
  })

  test('run out', () => {
    expect(buildLowStockPayload(p({ is_out: true, remaining_units: 0, days_remaining: 0 }))).toEqual({
      title: 'Metformin has run out',
      body: 'Time to arrange a refill.',
      data: { kind: 'low_stock', medicationId: 'm' },
    })
  })

  test('a numeric string from the database still reads as days', () => {
    expect(buildLowStockPayload(p({ days_remaining: '2.0' })).body).toBe('About 2 days left. Time to arrange a refill.')
  })
})

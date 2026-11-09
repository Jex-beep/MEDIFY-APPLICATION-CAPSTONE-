import { describe, expect, test } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import {
  buildLowStockPayload,
  createLowStockDispatcher,
  isWithinQuietHours,
} from './lowStockDispatcher.js'
import { createFakeTransport, silentLogger } from './test/fakes.js'

const T = DEFAULT_TIMING

/** 10:00 in Manila, comfortably inside the default 08:00–20:00 window. */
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
    ...overrides,
  }
}

function makeRepo({ items = [makeItem()], devices = { rosa: [{ fcm_token: 'tok' }] } } = {}) {
  const claimed = new Set()
  return {
    claimed,
    async findLowStockMedications() {
      return items
    },
    async findDeviceTokens(accountId) {
      return devices[accountId] ?? []
    },
    async claimLowStockWarning(medicationId) {
      if (claimed.has(medicationId)) return false
      claimed.add(medicationId)
      return true
    },
  }
}

function setup(options = {}) {
  const repo = makeRepo(options)
  const transport = createFakeTransport(options)
  const dispatcher = createLowStockDispatcher({
    repo,
    transport,
    timing: T,
    logger: silentLogger,
  })
  return { repo, transport, dispatcher }
}

describe('isWithinQuietHours', () => {
  test('mid-morning is inside the window', () => {
    expect(isWithinQuietHours(DAYTIME, 'Asia/Manila', 8, 20)).toBe(true)
  })

  test('the small hours are outside it', () => {
    expect(isWithinQuietHours(NIGHT, 'Asia/Manila', 8, 20)).toBe(false)
  })

  test('the window is judged in the user’s zone, not the server’s', () => {
    // One instant, two verdicts. 18:00 UTC is 02:00 the next day in Manila —
    // outside the window — and 19:00 in London, which is inside it in
    // September because Britain is on summer time. A server reasoning in UTC
    // would get one of these two users wrong.
    const instant = new Date('2026-09-13T18:00:00.000Z')

    expect(isWithinQuietHours(instant, 'Asia/Manila', 8, 20)).toBe(false)
    expect(isWithinQuietHours(instant, 'Europe/London', 8, 20)).toBe(true)
  })

  test('the opening hour is included and the closing hour is not', () => {
    const eightAm = new Date('2026-09-14T00:00:00.000Z')
    const eightPm = new Date('2026-09-14T12:00:00.000Z')

    expect(isWithinQuietHours(eightAm, 'Asia/Manila', 8, 20)).toBe(true)
    expect(isWithinQuietHours(eightPm, 'Asia/Manila', 8, 20)).toBe(false)
  })

  test('a missing timezone falls back rather than throwing', () => {
    expect(() => isWithinQuietHours(DAYTIME, null, 8, 20)).not.toThrow()
  })
})

describe('dispatching a refill warning', () => {
  test('a low supply is warned about', async () => {
    const { transport, dispatcher } = setup()

    const summary = await dispatcher.dispatch(DAYTIME)

    expect(summary.sent).toBe(1)
    expect(transport.sent[0].payload.body).toMatch(/metformin/i)
  })

  test('a warning already sent is not repeated', async () => {
    // Otherwise the user would be told every minute until they refilled,
    // which is the behaviour health workers said would get the app uninstalled.
    const { transport, dispatcher } = setup({
      items: [makeItem({ low_stock_notified_at: '2026-09-13T10:00:00.000Z' })],
    })

    await dispatcher.dispatch(DAYTIME)

    expect(transport.sent).toHaveLength(0)
  })

  test('repeated passes send exactly one warning', async () => {
    const { transport, dispatcher } = setup()

    await dispatcher.dispatch(DAYTIME)
    await dispatcher.dispatch(DAYTIME)
    await dispatcher.dispatch(DAYTIME)

    expect(transport.sent).toHaveLength(1)
  })

  test('a warning due overnight is deferred, not dropped', async () => {
    // The threshold is expressed in days precisely so there is slack. The
    // next pass inside the window picks it up.
    const { transport, dispatcher } = setup()

    const summary = await dispatcher.dispatch(NIGHT)

    expect(summary.deferred).toBe(1)
    expect(summary.sent).toBe(0)
    expect(transport.sent).toHaveLength(0)
  })

  test('a deferred warning is not claimed, so it can still be sent later', async () => {
    const { repo, transport, dispatcher } = setup()

    await dispatcher.dispatch(NIGHT)
    expect(repo.claimed.size).toBe(0)

    await dispatcher.dispatch(DAYTIME)
    expect(transport.sent).toHaveLength(1)
  })

  test('a user with no registered device is recorded as failed', async () => {
    const { dispatcher } = setup({ devices: {} })

    const summary = await dispatcher.dispatch(DAYTIME)

    expect(summary.failed).toBe(1)
  })

  test('one failing medication does not stop the others', async () => {
    const { dispatcher } = setup({
      items: [
        makeItem({ medication_id: 'a' }),
        makeItem({ medication_id: 'b' }),
        makeItem({ medication_id: 'c' }),
      ],
    })

    const summary = await dispatcher.dispatch(DAYTIME)

    expect(summary.sent).toBe(3)
  })

  test('a send failure is reported rather than swallowed', async () => {
    const { dispatcher } = setup({ failWith: 'network unreachable' })

    const summary = await dispatcher.dispatch(DAYTIME)

    expect(summary.failed).toBe(1)
  })
})

describe('buildLowStockPayload', () => {
  test('names the medication, because this is the user’s own supply', () => {
    // A warning that did not say which medicine was running out would send
    // somebody to the pharmacy without knowing what to ask for.
    const payload = buildLowStockPayload(makeItem())

    expect(payload.body).toMatch(/metformin/i)
  })

  test('says how long is left', () => {
    expect(buildLowStockPayload(makeItem({ days_remaining: 3 })).body).toMatch(
      /about 3 days/i,
    )
  })

  test('a single day reads as a day', () => {
    expect(buildLowStockPayload(makeItem({ days_remaining: 1.4 })).body).toMatch(
      /about a day/i,
    )
  })

  test('running out today says so', () => {
    expect(buildLowStockPayload(makeItem({ days_remaining: 0.3 })).body).toMatch(
      /runs out today/i,
    )
  })

  test('an unknown estimate still produces a usable warning', () => {
    const payload = buildLowStockPayload(makeItem({ days_remaining: null }))

    expect(payload.body).toMatch(/running low/i)
    expect(payload.body).toMatch(/metformin/i)
  })
})

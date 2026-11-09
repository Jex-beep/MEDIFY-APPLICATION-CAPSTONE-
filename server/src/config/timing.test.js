import { describe, expect, test, vi } from 'vitest'

import { DEFAULT_TIMING, createTimingLoader, fromRow } from './timing.js'

describe('fromRow', () => {
  test('maps a complete row', () => {
    const timing = fromRow({
      grace_high_minutes: 10,
      grace_medium_minutes: 20,
      grace_low_minutes: 40,
      escalation_minutes: 45,
      guard_cap_minutes: 90,
      schedule_horizon_days: 7,
      low_stock_from_hour: 9,
      low_stock_to_hour: 21,
    })

    expect(timing).toEqual({
      graceHighMinutes: 10,
      graceMediumMinutes: 20,
      graceLowMinutes: 40,
      escalationMinutes: 45,
      guardCapMinutes: 90,
      scheduleHorizonDays: 7,
      lowStockFromHour: 9,
      lowStockToHour: 21,
    })
  })

  test('midnight is a valid quiet-hours boundary', () => {
    // Hours differ from every other value here in that zero is meaningful,
    // so they cannot go through the positive-number check.
    const timing = fromRow({ low_stock_from_hour: 0, low_stock_to_hour: 23 })

    expect(timing.lowStockFromHour).toBe(0)
    expect(timing.lowStockToHour).toBe(23)
  })

  test('an hour outside 0-23 falls back', () => {
    const timing = fromRow({ low_stock_from_hour: 25, low_stock_to_hour: -1 })

    expect(timing.lowStockFromHour).toBe(DEFAULT_TIMING.lowStockFromHour)
    expect(timing.lowStockToHour).toBe(DEFAULT_TIMING.lowStockToHour)
  })

  test('a missing column falls back rather than becoming undefined', () => {
    // An undefined grace period would make every dose either instantly late or
    // never late. A wrong-but-sane number is strictly better than NaN here.
    const timing = fromRow({ grace_high_minutes: 10 })

    expect(timing.graceHighMinutes).toBe(10)
    expect(timing.graceMediumMinutes).toBe(DEFAULT_TIMING.graceMediumMinutes)
  })

  test('a null or non-numeric value falls back', () => {
    const timing = fromRow({
      grace_high_minutes: null,
      grace_medium_minutes: 'soon',
      grace_low_minutes: 0,
    })

    expect(timing.graceHighMinutes).toBe(DEFAULT_TIMING.graceHighMinutes)
    expect(timing.graceMediumMinutes).toBe(DEFAULT_TIMING.graceMediumMinutes)
    expect(timing.graceLowMinutes).toBe(DEFAULT_TIMING.graceLowMinutes)
  })

  test('no row at all yields the confirmed defaults', () => {
    expect(fromRow(null)).toEqual({ ...DEFAULT_TIMING })
    expect(fromRow(undefined)).toEqual({ ...DEFAULT_TIMING })
  })

  test('the defaults are the values confirmed with health workers', () => {
    expect(DEFAULT_TIMING.graceHighMinutes).toBe(15)
    expect(DEFAULT_TIMING.graceMediumMinutes).toBe(30)
    expect(DEFAULT_TIMING.graceLowMinutes).toBe(60)
    expect(DEFAULT_TIMING.escalationMinutes).toBe(60)
    expect(DEFAULT_TIMING.guardCapMinutes).toBe(120)
  })
})

describe('createTimingLoader', () => {
  test('reads the row once and caches it', async () => {
    const readRow = vi.fn().mockResolvedValue({ grace_high_minutes: 10 })
    const loader = createTimingLoader(readRow)

    await loader.load()
    await loader.load()

    expect(readRow).toHaveBeenCalledTimes(1)
  })

  test('reset causes the next load to read again', async () => {
    const readRow = vi.fn().mockResolvedValue({ grace_high_minutes: 10 })
    const loader = createTimingLoader(readRow)

    await loader.load()
    loader.reset()
    await loader.load()

    expect(readRow).toHaveBeenCalledTimes(2)
  })

  test('a failed read falls back to defaults rather than throwing', async () => {
    // Grace evaluation must not stop because a configuration read failed. An
    // alert on default values beats no alert at all.
    const onError = vi.fn()
    const loader = createTimingLoader(
      vi.fn().mockRejectedValue(new Error('connection refused')),
      { onError },
    )

    await expect(loader.load()).resolves.toEqual({ ...DEFAULT_TIMING })
    expect(onError).toHaveBeenCalledOnce()
  })

  test('a failure is reported rather than swallowed', async () => {
    const onError = vi.fn()
    const failure = new Error('connection refused')
    const loader = createTimingLoader(vi.fn().mockRejectedValue(failure), { onError })

    await loader.load()

    expect(onError).toHaveBeenCalledWith(failure)
  })
})

import { describe, expect, test } from 'vitest'

import { DEFAULT_TIMING } from './config/timing.js'
import {
  alertStageDue,
  buildAlertPayload,
  escalationDeadline,
  graceDeadline,
  gracePeriodMinutes,
  graceStartsAt,
  isDue,
  isResolved,
  isUnverified,
  isWithinGracePeriod,
  needsPrompt,
} from './graceEvaluator.js'

/**
 * The arithmetic behind the companion safety net.
 *
 * A simulated clock is used throughout: every test states the instant it is
 * asking about, so none of them depend on when they are run.
 */

const T = DEFAULT_TIMING
const BASE = new Date('2026-09-02T08:00:00.000Z')

/** An instant, in minutes relative to the dose's scheduled time. */
const at = (minutes) => new Date(BASE.getTime() + minutes * 60_000)

function clockDose(overrides = {}) {
  return {
    id: 'dose-1',
    status: 'pending',
    scheduledFor: BASE.toISOString(),
    windowEndsAt: null,
    priority: 'medium',
    ...overrides,
  }
}

function windowDose(overrides = {}) {
  // A morning dose: window opens at the scheduled time, closes five hours on.
  return clockDose({
    windowEndsAt: at(300).toISOString(),
    ...overrides,
  })
}

describe('gracePeriodMinutes', () => {
  test('high priority produces the shortest window', () => {
    expect(gracePeriodMinutes('high', T)).toBe(15)
  })

  test('medium priority sits between the two', () => {
    expect(gracePeriodMinutes('medium', T)).toBe(30)
  })

  test('low priority allows the most time', () => {
    expect(gracePeriodMinutes('low', T)).toBe(60)
  })

  test('higher priority always means a faster alert', () => {
    // The ordering is the requirement, not the specific numbers (FR-31).
    expect(gracePeriodMinutes('high', T)).toBeLessThan(gracePeriodMinutes('medium', T))
    expect(gracePeriodMinutes('medium', T)).toBeLessThan(gracePeriodMinutes('low', T))
  })

  test('an unrecognised priority falls back rather than dropping the dose', () => {
    // Skipping the dose would mean no alert at all, which is the single
    // outcome the companion arrangement exists to prevent.
    expect(gracePeriodMinutes(undefined, T)).toBe(T.graceMediumMinutes)
    expect(gracePeriodMinutes('urgent', T)).toBe(T.graceMediumMinutes)
  })
})

describe('graceStartsAt', () => {
  test('a clock dose counts from its scheduled time', () => {
    expect(graceStartsAt(clockDose()).toISOString()).toBe(BASE.toISOString())
  })

  test('a windowed dose counts from the end of the window, not its opening', () => {
    // A dose given as "morning" is not late until the morning is over.
    expect(graceStartsAt(windowDose()).toISOString()).toBe(at(300).toISOString())
  })
})

describe('graceDeadline', () => {
  test('a high-priority clock dose is reportable 15 minutes after it is due', () => {
    expect(graceDeadline(clockDose({ priority: 'high' }), T).toISOString()).toBe(
      at(15).toISOString(),
    )
  })

  test('a high-priority morning dose is reportable 15 minutes after the window closes', () => {
    // The manuscript's worked example: a high-priority dose in the morning
    // window (06:00-11:00) reaches the companion at 11:15.
    expect(graceDeadline(windowDose({ priority: 'high' }), T).toISOString()).toBe(
      at(315).toISOString(),
    )
  })

  test('a low-priority dose allows a full hour', () => {
    expect(graceDeadline(clockDose({ priority: 'low' }), T).toISOString()).toBe(
      at(60).toISOString(),
    )
  })
})

describe('escalationDeadline', () => {
  test('the second alert falls an hour after the first', () => {
    expect(escalationDeadline(clockDose({ priority: 'high' }), T).toISOString()).toBe(
      at(75).toISOString(),
    )
  })
})

describe('isDue / isResolved / isWithinGracePeriod', () => {
  test('a dose is not due a minute before its time', () => {
    expect(isDue(clockDose(), at(-1))).toBe(false)
  })

  test('a dose is due exactly on its scheduled time', () => {
    expect(isDue(clockDose(), at(0))).toBe(true)
  })

  test('confirmed and skipped are both resolved', () => {
    expect(isResolved(clockDose({ status: 'confirmed' }))).toBe(true)
    expect(isResolved(clockDose({ status: 'skipped' }))).toBe(true)
  })

  test('pending and missed are not resolved', () => {
    expect(isResolved(clockDose({ status: 'pending' }))).toBe(false)
    expect(isResolved(clockDose({ status: 'missed' }))).toBe(false)
  })

  test('the user may still confirm inside the grace period', () => {
    expect(isWithinGracePeriod(clockDose({ priority: 'high' }), T, at(14))).toBe(true)
  })

  test('the grace period is over once the deadline is reached', () => {
    expect(isWithinGracePeriod(clockDose({ priority: 'high' }), T, at(15))).toBe(false)
  })
})

describe('needsPrompt', () => {
  test('a due dose earns a prompt', () => {
    expect(needsPrompt(clockDose(), at(0))).toBe(true)
  })

  test('a dose not yet due earns nothing', () => {
    expect(needsPrompt(clockDose(), at(-1))).toBe(false)
  })

  test('no prompt is issued for a dose already confirmed', () => {
    expect(needsPrompt(clockDose({ status: 'confirmed' }), at(0))).toBe(false)
  })

  test('no prompt is issued for a dose deliberately skipped', () => {
    // FR-29: a prompt for a dose the user has already dealt with is exactly
    // the alert fatigue this design exists to avoid.
    expect(needsPrompt(clockDose({ status: 'skipped' }), at(0))).toBe(false)
  })

  test('a dose already prompted is not prompted again', () => {
    // The scheduler fires every minute; without this it would prompt on each
    // pass for the rest of the day.
    expect(needsPrompt(clockDose(), at(30), true)).toBe(false)
  })
})

describe('alertStageDue', () => {
  const dose = clockDose({ priority: 'high' })

  test('nothing is owed while the dose is inside its grace period', () => {
    expect(alertStageDue(dose, T, at(14), 0)).toBe(0)
  })

  test('the first alert is owed the moment the grace period elapses', () => {
    expect(alertStageDue(dose, T, at(15), 0)).toBe(1)
  })

  test('the first alert is not owed twice', () => {
    expect(alertStageDue(dose, T, at(30), 1)).toBe(0)
  })

  test('the escalation is owed an hour after the first alert', () => {
    expect(alertStageDue(dose, T, at(75), 1)).toBe(2)
  })

  test('alerting stops after the second stage, however late it gets', () => {
    // FR-33 limits this to two stages: health workers advised that repeated
    // notification would prompt the user to uninstall the application.
    expect(alertStageDue(dose, T, at(600), 2)).toBe(0)
    expect(alertStageDue(dose, T, at(6000), 2)).toBe(0)
  })

  test('confirming the dose stops alerting at any stage', () => {
    const confirmed = clockDose({ priority: 'high', status: 'confirmed' })
    expect(alertStageDue(confirmed, T, at(15), 0)).toBe(0)
    expect(alertStageDue(confirmed, T, at(75), 1)).toBe(0)
  })

  test('a deliberate skip suppresses the companion alert', () => {
    // FR-18: an omission the user has recorded does not require a check-in.
    const skipped = clockDose({ priority: 'high', status: 'skipped' })
    expect(alertStageDue(skipped, T, at(15), 0)).toBe(0)
  })

  test('a windowed dose alerts from the end of its window', () => {
    const morning = windowDose({ priority: 'high' })
    expect(alertStageDue(morning, T, at(100), 0)).toBe(0)
    expect(alertStageDue(morning, T, at(315), 0)).toBe(1)
  })

  test('a low-priority dose is not reported as early as a high-priority one', () => {
    const low = clockDose({ priority: 'low' })
    expect(alertStageDue(low, T, at(15), 0)).toBe(0)
    expect(alertStageDue(low, T, at(60), 0)).toBe(1)
  })
})

describe('isUnverified', () => {
  test('a device that has never synchronised makes the alert unverified', () => {
    expect(isUnverified(clockDose(), T, null)).toBe(true)
  })

  test('a device last seen before the dose was due makes the alert unverified', () => {
    // A confirmation recorded offline may not have reached the server yet, so
    // the companion is told the dose could not be verified (NFR-15).
    expect(isUnverified(clockDose(), T, at(-10))).toBe(true)
  })

  test('a device seen since the dose was due gives a verified alert', () => {
    expect(isUnverified(clockDose(), T, at(5))).toBe(false)
  })

  test('a windowed dose measures sync against the end of the window', () => {
    expect(isUnverified(windowDose(), T, at(200))).toBe(true)
    expect(isUnverified(windowDose(), T, at(310))).toBe(false)
  })
})

describe('buildAlertPayload', () => {
  const base = {
    primaryUserDisplayName: 'Rosa',
    medicationName: 'Metformin',
    discloseMedicationName: false,
    unverified: false,
  }

  test('the medication name is withheld by default', () => {
    const payload = buildAlertPayload(base)

    expect(payload.body).not.toMatch(/metformin/i)
    expect(payload.data.medicationName).toBeUndefined()
  })

  test('the medication name appears only where the user enabled it', () => {
    const payload = buildAlertPayload({ ...base, discloseMedicationName: true })

    expect(payload.body).toMatch(/metformin/i)
    expect(payload.data.medicationName).toBe('Metformin')
  })

  test('the payload never carries dosage or priority', () => {
    // NFR-18: these are withheld whatever the settings say. Passing them in
    // must not put them on the wire.
    const payload = buildAlertPayload({
      ...base,
      discloseMedicationName: true,
      dosage: '500 mg',
      priority: 'high',
    })

    const serialised = JSON.stringify(payload)
    expect(serialised).not.toMatch(/500 mg/)
    expect(serialised).not.toMatch(/priority/i)
  })

  test('the alert identifies the primary user', () => {
    expect(buildAlertPayload(base).body).toMatch(/rosa/i)
  })

  test('an unverified alert says the dose could not be verified, not that it was missed', () => {
    const payload = buildAlertPayload({ ...base, unverified: true })

    expect(payload.body).toMatch(/could not verify/i)
    expect(payload.data.unverified).toBe(true)
  })

  test('a verified alert states the dose was not confirmed', () => {
    const payload = buildAlertPayload(base)

    expect(payload.body).toMatch(/has not confirmed/i)
    expect(payload.data.unverified).toBe(false)
  })

  test('a disclosure flag that is merely truthy does not release the name', () => {
    // The check is strict on purpose: a string "false" out of a JSON column
    // must not be read as consent to disclose.
    const payload = buildAlertPayload({ ...base, discloseMedicationName: 'false' })

    expect(payload.body).not.toMatch(/metformin/i)
  })

  test('a missing display name still produces a usable alert', () => {
    const payload = buildAlertPayload({ ...base, primaryUserDisplayName: null })

    expect(payload.body.length).toBeGreaterThan(0)
    expect(payload.body).toMatch(/check in/i)
  })
})

import { describe, expect, test } from 'vitest'

import { alertText, buildAlertPayload, formatAlertTime } from './alertCopy.js'

/**
 * The fixture and expected strings below are shared with src/domain/companion-copy.test.ts
 * (ALERT_COPY_FIXTURE there): the push text and the in-app notice card must say the same.
 * The app joins times with a non-breaking space; compare with plain spaces.
 */
const BASE = {
  primary_name: 'Rosa',
  medication_name: 'Metformin',
  dosage: '500 mg',
  scheduled_for: '2026-09-14T12:00:00.000Z', // 8:00 pm in Manila
  schedule_kind: 'clock',
  window_name: null,
  stage: 1,
  unverified: false,
}

const EXPECTED = {
  verified: {
    title: "Rosa hasn't confirmed Metformin",
    body: "Metformin 500 mg, due 8:00 pm, wasn't confirmed in time. You may want to check in with Rosa.",
  },
  unverified: {
    title: "Medify couldn't verify Rosa's Metformin",
    body:
      "Metformin 500 mg, due 8:00 pm, could not be verified. Rosa's phone hasn't synced, so it may have been taken. You may want to check in with Rosa.",
  },
  stage2Title: "Still not confirmed: Rosa hasn't confirmed Metformin",
  windowBody: "Metformin 500 mg, due this morning, wasn't confirmed in time. You may want to check in with Rosa.",
}

describe('alert copy (FR-34)', () => {
  test('a verified alert names the person, medicine, dose and time', () => {
    expect(alertText(BASE, 'Asia/Manila')).toEqual(EXPECTED.verified)
  })

  test('an unverified alert says it could not be verified, not that it was missed', () => {
    expect(alertText({ ...BASE, unverified: true }, 'Asia/Manila')).toEqual(EXPECTED.unverified)
  })

  test('the escalation is prefixed', () => {
    expect(alertText({ ...BASE, stage: 2 }, 'Asia/Manila').title).toBe(EXPECTED.stage2Title)
  })

  test('a windowed dose says the part of the day', () => {
    const payload = { ...BASE, schedule_kind: 'window', window_name: 'morning' }
    expect(alertText(payload, 'Asia/Manila').body).toBe(EXPECTED.windowBody)
  })

  test('times follow the owner timezone', () => {
    expect(formatAlertTime(BASE.scheduled_for, 'Asia/Manila')).toBe('8:00 pm')
    expect(formatAlertTime(BASE.scheduled_for, 'UTC')).toBe('12:00 pm')
    expect(formatAlertTime('2026-09-14T00:05:00.000Z', 'Asia/Manila')).toBe('8:05 am')
  })

  test('the push data carries no personal details', () => {
    const push = buildAlertPayload({ ...BASE, stage: 2, unverified: true }, 'Asia/Manila')
    expect(push.data).toEqual({ kind: 'companion_alert', unverified: true, stage: 2 })
    expect(JSON.stringify(push.data)).not.toMatch(/rosa|metformin|500/i)
  })

  test('the alert never carries the dosage form or priority', () => {
    const wire = JSON.stringify(buildAlertPayload({ ...BASE, form: 'tablet', priority: 'high' }, 'Asia/Manila'))
    expect(wire).not.toMatch(/tablet/)
    expect(wire).not.toMatch(/priority|\bhigh\b/i)
  })
})

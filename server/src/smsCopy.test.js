import { describe, expect, test } from 'vitest'

import { smsText } from './smsCopy.js'

const DOSE = {
  primary_name: 'Rosa',
  medication_name: 'Metformin',
  dosage: '500 mg',
  scheduled_for: '2026-09-14T12:00:00.000Z', // 8:00 pm in Manila
  schedule_kind: 'clock',
  window_name: null,
}

const msg = (kind, payload, extra = {}) => ({ kind, payload, timezone: 'Asia/Manila', ...extra })

describe('the due-dose prompt text (FR-27)', () => {
  test('names the medicine, dose and time on the person\'s own phone, and asks to confirm in the app', () => {
    expect(smsText(msg('due_prompt', DOSE))).toBe(
      'Medify: Metformin 500 mg is due at 8:00 pm. Open Medify to confirm when you have taken it.',
    )
  })

  test('a window dose says the part of the day', () => {
    const payload = { ...DOSE, schedule_kind: 'window', window_name: 'morning' }
    expect(smsText(msg('due_prompt', payload))).toBe(
      'Medify: Metformin 500 mg is due this morning. Open Medify to confirm when you have taken it.',
    )
  })

  test('the time is the owner\'s local time', () => {
    expect(smsText({ ...msg('due_prompt', DOSE), timezone: 'UTC' })).toContain('due at 12:00 pm')
  })

  test('never records anything and never says to take a dose now', () => {
    const text = smsText(msg('due_prompt', DOSE))
    expect(text).not.toMatch(/reply|recorded|take it now/i)
  })
})

describe('companion alert texts (FR-32, FR-33, FR-34, NFR-15)', () => {
  test('the stage 1 alert is the in-app alert, title then body', () => {
    expect(smsText(msg('companion_alert', { ...DOSE, stage: 1, unverified: false }))).toBe(
      "Medify: Rosa hasn't confirmed Metformin. Metformin 500 mg, due 8:00 pm, wasn't confirmed in time. " +
        'You may want to check in with Rosa.',
    )
  })

  test('an unverified alert says it could not be verified', () => {
    const text = smsText(msg('companion_alert', { ...DOSE, stage: 1, unverified: true }))
    expect(text).toContain("Medify couldn't verify Rosa's Metformin")
    expect(text).not.toContain("wasn't confirmed in time")
  })

  test('the escalation says so', () => {
    expect(smsText(msg('companion_alert', { ...DOSE, stage: 2, unverified: false }))).toMatch(
      /^Medify: Still not confirmed: Rosa hasn't confirmed Metformin\./,
    )
  })
})

describe('the follow-up text (FR-30c)', () => {
  const late = { ...DOSE, confirmed_at: '2026-09-14T12:40:00.000Z', received_at: '2026-09-14T12:40:01.000Z' }

  test('says the dose was confirmed and when', () => {
    expect(smsText(msg('alert_followup', { ...late, recorded_offline: false }))).toBe(
      'Medify: Rosa has now confirmed the dose. The 8:00 pm Metformin dose you were told about was confirmed at 8:40 pm.',
    )
  })

  test('a confirmation that waited on an offline phone says when it reached Medify', () => {
    const payload = { ...late, received_at: '2026-09-14T13:30:00.000Z', recorded_offline: true }
    expect(smsText(msg('alert_followup', payload))).toBe(
      "Medify: Rosa has now confirmed the dose. The 8:00 pm Metformin dose you were told about was confirmed at 8:40 pm on Rosa's phone. " +
        'The phone was offline, so this reached Medify at 9:30 pm.',
    )
  })
})

describe('pairing notices by text (FR-06)', () => {
  const cases = [
    ['primary_suspended', { primary_name: 'Rosa', reason: 'deactivated' },
      "Rosa has deactivated their account, so you won't get alerts for Rosa's doses. If Rosa signs in again, alerts resume."],
    ['primary_suspended', { primary_name: 'Rosa', reason: 'deletion_requested' },
      "Rosa has asked to delete their account, so you won't get alerts for Rosa's doses."],
    ['primary_suspended', { primary_name: 'Rosa', reason: 'admin_deactivated' },
      "Rosa's account isn't active, so you won't get alerts for Rosa's doses."],
    ['primary_resumed', { primary_name: 'Rosa' },
      "Rosa's account is active again, so alerts for Rosa's doses are back on."],
    ['companion_suspended', { companion_name: 'Miguel' },
      "Miguel's account isn't active, so no one is told when you don't confirm a dose."],
    ['companion_resumed', { companion_name: 'Miguel' },
      "Miguel's account is active again, so Miguel is told when you don't confirm a dose."],
    ['companion_left', { companion_name: 'Miguel' },
      'Miguel stopped being your companion, so no one is told when you don\'t confirm a dose. You can ask someone else on Companions.'],
    ['primary_deleted', { primary_name: 'Rosa' },
      "Rosa's account has been deleted, so you will no longer get alerts for their doses."],
    ['companion_deleted', { companion_name: 'Miguel' },
      "Miguel's account has been deleted, so they are no longer your companion. You can ask someone else on Companions."],
  ]

  test.each(cases)('%s is the in-app notice wording', (noticeKind, payload, expected) => {
    expect(smsText(msg('pairing_notice', payload, { notice_kind: noticeKind }))).toBe(`Medify: ${expected}`)
  })
})

describe('a text is never sent half-built', () => {
  test('an unknown kind throws', () => {
    expect(() => smsText(msg('low_stock', DOSE))).toThrow(/kind/)
  })

  test('an unknown notice kind or suspension reason throws', () => {
    expect(() => smsText(msg('pairing_notice', { primary_name: 'Rosa' }, { notice_kind: 'other' }))).toThrow()
    expect(() =>
      smsText(msg('pairing_notice', { primary_name: 'Rosa', reason: 'x' }, { notice_kind: 'primary_suspended' })),
    ).toThrow()
  })

  test.each(['medication_name', 'dosage', 'scheduled_for'])('a prompt without %s throws', (field) => {
    const payload = { ...DOSE }
    delete payload[field]
    expect(() => smsText(msg('due_prompt', payload))).toThrow(field)
  })

  test('an alert without the person\'s name throws', () => {
    expect(() => smsText(msg('companion_alert', { ...DOSE, primary_name: '' }))).toThrow('primary_name')
  })

  test('a follow-up without its confirmation time throws', () => {
    expect(() => smsText(msg('alert_followup', DOSE))).toThrow('confirmed_at')
  })

  test('a missing payload throws', () => {
    expect(() => smsText({ kind: 'due_prompt', timezone: 'Asia/Manila' })).toThrow()
  })
})

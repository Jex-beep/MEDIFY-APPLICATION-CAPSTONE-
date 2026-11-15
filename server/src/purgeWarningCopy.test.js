import { describe, expect, test } from 'vitest'

import { formatKeepUntil, purgeWarningText } from './purgeWarningCopy.js'

describe('the purge warning text (FR-05a)', () => {
  test('states the last day twice and what to do', () => {
    expect(purgeWarningText('2027-12-14')).toBe(
      'Medify: your account is deactivated. It will be permanently deleted, with all its records, ' +
        'after 14 December 2027. To keep it, sign in and reactivate it on or before 14 December 2027.',
    )
  })

  test('the day is taken as written, never shifted by a time zone', () => {
    expect(formatKeepUntil('2027-01-01')).toBe('1 January 2027')
    expect(formatKeepUntil('2028-02-29')).toBe('29 February 2028')
    expect(formatKeepUntil('2027-12-31')).toBe('31 December 2027')
  })

  test.each([undefined, null, '', '2027-12-14T00:00:00Z', '14/12/2027', '2027-02-30', '2027-13-01', '2027-00-10'])(
    'refuses %s instead of sending a wrong date',
    (value) => {
      expect(() => purgeWarningText(value)).toThrow(/no valid date/)
    },
  )

  test('says nothing about the person', () => {
    expect(purgeWarningText('2027-12-14')).not.toMatch(/medicine|dose|tablet|companion/i)
  })
})

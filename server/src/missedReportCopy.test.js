import { describe, expect, test } from 'vitest'

import { MISSED_REPORT_TITLE, buildMissedReportPayload, missedReportBody } from './missedReportCopy.js'

describe('the weekly missed-dose report push (FR-39i, mockup 175)', () => {
  test('the mockup wording for several doses', () => {
    expect(buildMissedReportPayload({ missed_count: 3, week_start: '2026-09-14' })).toEqual({
      title: 'Your weekly missed-dose report is ready',
      body: "3 doses weren't confirmed in time last week. Tap to see which ones.",
      data: { kind: 'missed_report', weekStart: '2026-09-14' },
    })
  })

  test('one dose is singular', () => {
    expect(missedReportBody(1)).toBe("1 dose wasn't confirmed in time last week. Tap to see which ones.")
  })

  test('names no person and no medicine (it shows on a lock screen)', () => {
    const payload = buildMissedReportPayload({ missed_count: 2, week_start: '2026-09-14' })
    expect(payload.title).toBe(MISSED_REPORT_TITLE)
    expect(Object.keys(payload.data)).toEqual(['kind', 'weekStart'])
  })

  test.each([
    [{ missed_count: 0, week_start: '2026-09-14' }],
    [{ missed_count: -1, week_start: '2026-09-14' }],
    [{ missed_count: 1.5, week_start: '2026-09-14' }],
    [{ missed_count: '3', week_start: '2026-09-14' }],
    [{ missed_count: 3, week_start: '14 September' }],
    [{ missed_count: 3 }],
    [null],
  ])('refuses to build a push from %j', (input) => {
    expect(() => buildMissedReportPayload(input)).toThrow()
  })
})

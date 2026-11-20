/**
 * The weekly missed-dose report push (FR-39i, mockup 175 right).
 *
 * It shows on a lock screen, so it names no person and no medicine: only the count. The list
 * itself is in the app (Record -> Missed doses). Same wording as the app's card.
 */

export const MISSED_REPORT_TITLE = 'Your weekly missed-dose report is ready'

const TAP = 'Tap to see which ones.'
const DAY_KEY = /^\d{4}-\d{2}-\d{2}$/

/** "3 doses weren't confirmed in time last week. Tap to see which ones." */
export function missedReportBody(count) {
  const what = count === 1 ? "1 dose wasn't" : `${count} doses weren't`
  return `${what} confirmed in time last week. ${TAP}`
}

/**
 * Builds the push for a compiled report. A count that is not a positive whole number, or a
 * week that is not YYYY-MM-DD, throws: nothing is ever sent half-built.
 */
export function buildMissedReportPayload(report) {
  const count = report?.missed_count
  const week = report?.week_start
  if (!Number.isInteger(count) || count < 1) {
    throw new Error('missed report: the count must be a positive whole number')
  }
  if (typeof week !== 'string' || !DAY_KEY.test(week)) {
    throw new Error('missed report: the week must be YYYY-MM-DD')
  }
  return {
    title: MISSED_REPORT_TITLE,
    body: missedReportBody(count),
    data: { kind: 'missed_report', weekStart: week },
  }
}

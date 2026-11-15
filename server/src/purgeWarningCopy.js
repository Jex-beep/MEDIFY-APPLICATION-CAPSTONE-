/**
 * The text of the FR-05a warning: the account will be purged, when, and how to keep it.
 *
 * It carries no name, no medicine and nothing else about the person: a phone number can change
 * hands in a year, so the text must be safe for a stranger to read.
 */

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/**
 * "2027-12-14" -> "14 December 2027". The database has already worked the day out in the
 * account's time zone, so it is formatted from its parts and never through a local Date (which
 * would shift it by the server's own zone). Anything that is not a real calendar day throws:
 * a warning with a wrong or empty date must not be sent.
 */
export function formatKeepUntil(isoDay) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(isoDay ?? ''))
  if (!match) throw new Error('The purge warning has no valid date.')
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])]
  const check = new Date(Date.UTC(year, month - 1, day))
  const isReal =
    check.getUTCFullYear() === year && check.getUTCMonth() === month - 1 && check.getUTCDate() === day
  if (!isReal) throw new Error('The purge warning has no valid date.')
  return `${day} ${MONTHS[month - 1]} ${year}`
}

export function purgeWarningText(keepUntil) {
  const day = formatKeepUntil(keepUntil)
  return (
    'Medify: your account is deactivated. It will be permanently deleted, with all its records, ' +
    `after ${day}. To keep it, sign in and reactivate it on or before ${day}.`
  )
}

/**
 * Companion alert copy (FR-34, NFR-15, NFR-18).
 *
 * Builds the push text from the notice payload written by issue_companion_alert(). That
 * payload is the single, audited set of facts a companion receives about a dose: the
 * primary user's name, the medicine, its dose and its time. Nothing else is read here, so
 * nothing else can leak. The strings match the app's notice cards
 * (src/domain/companion-copy.ts); the fixture in alertCopy.test.js is shared with that file's
 * tests.
 */

const WINDOW_TIME = Object.freeze({
  morning: 'this morning',
  afternoon: 'this afternoon',
  evening: 'this evening',
})

/** "8:00 pm" in the primary user's timezone (the app shows the same wall-clock time). */
export function formatAlertTime(iso, timeZone) {
  const parts = new Intl.DateTimeFormat('en-PH', {
    timeZone: timeZone || 'Asia/Manila',
    hour: 'numeric',
    minute: '2-digit',
    hour12: true,
  }).formatToParts(new Date(iso))
  const pick = (type) => parts.find((part) => part.type === type)?.value ?? ''
  return `${pick('hour')}:${pick('minute')} ${pick('dayPeriod').toLowerCase()}`
}

export function dueText(payload, timeZone) {
  const window = WINDOW_TIME[payload.window_name]
  if (payload.schedule_kind === 'window' && window) return window
  return formatAlertTime(payload.scheduled_for, timeZone)
}

/**
 * The FR-34 alert text for a dose_not_confirmed payload.
 *
 * @param {{ primary_name: string, medication_name: string, dosage: string,
 *   scheduled_for: string, schedule_kind: string, window_name: string | null,
 *   stage: number, unverified: boolean }} payload
 * @param {string} timeZone the primary user's timezone
 */
export function alertText(payload, timeZone) {
  const person = payload.primary_name
  const med = payload.medication_name
  const due = dueText(payload, timeZone)
  const what = `${med} ${payload.dosage}, due ${due}`
  const checkIn = `You may want to check in with ${person}.`
  const title = payload.unverified
    ? `Medify couldn't verify ${person}'s ${med}`
    : `${person} hasn't confirmed ${med}`
  const body = payload.unverified
    ? `${what}, could not be verified. ${person}'s phone hasn't synced, so it may have been taken. ${checkIn}`
    : `${what}, wasn't confirmed in time. ${checkIn}`
  return { title: payload.stage === 2 ? `Still not confirmed: ${title}` : title, body }
}

/** The push message: the text plus a data block that carries no personal details. */
export function buildAlertPayload(payload, timeZone) {
  const { title, body } = alertText(payload, timeZone)
  return {
    title,
    body,
    data: {
      kind: 'companion_alert',
      unverified: Boolean(payload.unverified),
      stage: payload.stage === 2 ? 2 : 1,
    },
  }
}

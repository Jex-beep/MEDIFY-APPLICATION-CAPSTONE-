/**
 * Reading Semaphore's answers (it-17 D2). Pure: no network, no clock.
 *
 * Semaphore documents one answer: a JSON array with one object per number, each with a
 * `message_id` and a `status` of Queued, Pending, Sent, Failed or Refunded. It does not
 * document its error answers. So only that array counts: Queued, Pending and Sent mean the
 * text was taken for sending (accepted), Failed and Refunded mean it was refused (final).
 * Anything else is an error, which the dispatcher retries and finally records as failed.
 * Nothing unreadable is ever taken for "accepted": an accepted FR-05a warning permits an
 * erasure, and an accepted alert text permits its follow-up.
 *
 * Error messages never quote an answer's values: they could hold a number or the key.
 */

const TAKEN = new Set(['queued', 'pending', 'sent'])
const REFUSED = new Set(['failed', 'refunded'])

export class SemaphoreError extends Error {
  /** @param {'unavailable' | 'rate_limited' | 'refused_key' | 'unreadable'} kind */
  constructor(kind, message) {
    super(message)
    this.name = 'SemaphoreError'
    this.kind = kind
  }
}

function errorForStatus(httpStatus) {
  if (httpStatus === 429) {
    return new SemaphoreError('rate_limited', 'Semaphore answered 429: too many requests, try again later')
  }
  if (httpStatus === 401 || httpStatus === 403) {
    return new SemaphoreError('refused_key', `Semaphore answered ${httpStatus}: check SEMAPHORE_API_KEY`)
  }
  if (httpStatus >= 500) {
    return new SemaphoreError('unavailable', `Semaphore answered ${httpStatus}: the service is unavailable`)
  }
  return new SemaphoreError('unreadable', `Semaphore answered ${httpStatus}, which is not a send answer`)
}

function unreadable(detail) {
  return new SemaphoreError('unreadable', `Semaphore's answer could not be read: ${detail}`)
}

/** Field names only, so a validation answer can be followed without quoting its contents. */
function fieldNames(value) {
  const names = Object.keys(value)
    .filter((key) => /^[A-Za-z_][\w-]{0,39}$/.test(key))
    .slice(0, 5)
  return names.length > 0 ? `an object with ${names.join(', ')}` : 'an object'
}

function parse(text) {
  try {
    return JSON.parse(text)
  } catch {
    throw unreadable('not JSON')
  }
}

function messageId(answer) {
  const id = answer.message_id
  if (typeof id === 'number' && Number.isFinite(id)) return String(id)
  if (typeof id === 'string' && id.trim() !== '') return id.trim().slice(0, 100)
  return null
}

/**
 * @param {number} httpStatus
 * @param {string} text the raw body
 * @returns {{ accepted: boolean, reference: string }}
 */
export function readSemaphoreAnswer(httpStatus, text) {
  if (!(httpStatus >= 200 && httpStatus < 300)) throw errorForStatus(httpStatus)

  const body = parse(text)
  if (!Array.isArray(body)) {
    throw unreadable(body !== null && typeof body === 'object' ? fieldNames(body) : 'not a list')
  }
  if (body.length !== 1) throw unreadable(`${body.length} answers for one number`)

  const [answer] = body
  if (answer === null || typeof answer !== 'object') throw unreadable('the answer is not an object')
  const reference = messageId(answer)
  if (reference === null) throw unreadable('no message id')

  const status = typeof answer.status === 'string' ? answer.status.trim().toLowerCase() : ''
  if (TAKEN.has(status)) return { accepted: true, reference }
  if (REFUSED.has(status)) return { accepted: false, reference }
  throw unreadable('an unknown status')
}

/**
 * The number as Semaphore's examples write it (639XXXXXXXXX), or null for anything that is
 * not a Philippine mobile number. Medify stores +639XXXXXXXXX.
 */
export function semaphoreNumber(to) {
  const digits = String(to ?? '').replace(/[\s-]/g, '')
  const match = /^(?:\+?63|0)(9\d{9})$/.exec(digits)
  return match ? `63${match[1]}` : null
}

/**
 * Semaphore silently drops a message that begins with the word "TEST" while answering as if it
 * were sent. Whether "Testing" counts is not documented, so the four letters are enough.
 */
export function startsWithTest(body) {
  return /^\s*test/i.test(String(body ?? ''))
}

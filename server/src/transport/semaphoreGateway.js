import { SemaphoreError, readSemaphoreAnswer, semaphoreNumber, startsWithTest } from './semaphoreAnswer.js'

/**
 * Semaphore, the SMS gateway of p. 96 Table 4 (it-17 D1).
 *
 * send() hands one queued text to the regular route (or the priority route, SEMAPHORE_ROUTE);
 * sendCode() hands a sign-in code to the OTP route. The answer is read by semaphoreAnswer.js:
 * accepted only when Semaphore took the text for sending, a final refusal when it said so,
 * and a thrown error for everything else, which the dispatcher retries.
 *
 * After a timeout, a network failure or a server error the route pauses for 30 seconds (after
 * a 429, for Retry-After), failing at once instead of waiting: texts are sent one at a time
 * inside the scheduler's pass, and an unreachable gateway must not hold up grace evaluation
 * and companion alerts. The pause is per route, so busy prompts never block a sign-in code.
 *
 * The API key travels only in the POST body: never in a URL, an error message or a log line.
 */

export const SEMAPHORE_BASE = 'https://api.semaphore.co/api/v4'
export const PAUSE_AFTER_FAULT_MS = 30_000
const MAX_RETRY_AFTER_SECONDS = 60
const ROUTES = { regular: '/messages', priority: '/priority' }
const CODE = /^\d{4,10}$/
const NOT_SENT = Object.freeze({ accepted: false, reference: null })

function retryAfterMs(headers) {
  const seconds = Number(headers?.get?.('retry-after'))
  if (!Number.isFinite(seconds) || seconds < 1) return PAUSE_AFTER_FAULT_MS
  return Math.min(seconds, MAX_RETRY_AFTER_SECONDS) * 1000
}

function isTimeout(error) {
  return error?.name === 'TimeoutError' || error?.name === 'AbortError'
}

export function createSemaphoreSmsGateway({
  apiKey,
  senderName = null,
  route = 'regular',
  fetchImpl = globalThis.fetch,
  clock = () => Date.now(),
  timeoutMs = 10_000,
  codeTimeoutMs = 4_000,
} = {}) {
  if (typeof apiKey !== 'string' || apiKey.trim() === '') {
    throw new Error('The Semaphore SMS gateway needs SEMAPHORE_API_KEY.')
  }
  const messagePath = ROUTES[route]
  if (!messagePath) throw new Error(`Unknown SEMAPHORE_ROUTE "${route}". Use "regular" or "priority".`)

  const key = apiKey.trim()
  const pausedUntil = new Map()

  function pause(path, ms) {
    pausedUntil.set(path, clock() + ms)
  }

  async function post(path, fields, limitMs) {
    if ((pausedUntil.get(path) ?? 0) > clock()) {
      throw new SemaphoreError('unavailable', 'Semaphore is paused after a fault; the text will be retried')
    }
    const form = new URLSearchParams({ apikey: key, ...fields })
    if (senderName) form.set('sendername', senderName)

    let response
    let text
    try {
      response = await fetchImpl(`${SEMAPHORE_BASE}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: form.toString(),
        signal: AbortSignal.timeout(limitMs),
      })
      text = await response.text()
    } catch (error) {
      pause(path, PAUSE_AFTER_FAULT_MS)
      throw isTimeout(error)
        ? new SemaphoreError('unavailable', `Semaphore did not answer within ${limitMs / 1000} s`)
        : new SemaphoreError('unavailable', 'Semaphore could not be reached')
    }

    try {
      return readSemaphoreAnswer(response.status, text)
    } catch (error) {
      if (error.kind === 'rate_limited') pause(path, retryAfterMs(response.headers))
      if (error.kind === 'unavailable') pause(path, PAUSE_AFTER_FAULT_MS)
      throw error
    }
  }

  return {
    name: 'semaphore',
    delivers: true,

    /** One text from the queue (FR-27, FR-32, FR-33, FR-30c, FR-06, FR-05a). */
    async send({ to, body }) {
      const number = semaphoreNumber(to)
      const message = String(body ?? '')
      if (!number || message.trim() === '' || startsWithTest(message)) return NOT_SENT
      return post(messagePath, { number, message }, timeoutMs)
    },

    /** A sign-in code (FR-01, the reset of entry 121). `text` holds {otp} where the code goes. */
    async sendCode({ to, code, text }) {
      if (!CODE.test(String(code ?? ''))) throw new Error('A code must be 4 to 10 digits.')
      if (!String(text ?? '').includes('{otp}')) throw new Error('A code text must contain {otp}.')
      const number = semaphoreNumber(to)
      if (!number) return NOT_SENT
      return post('/otp', { number, message: text, code }, codeTimeoutMs)
    },
  }
}

import { semaphoreNumber } from '../transport/semaphoreAnswer.js'
import { verifyWebhook } from './webhookSignature.js'

/**
 * The hosted auth service's "Send SMS" hook (it-17 D5; p. 96 Table 4, p. 41, paper-check U6).
 *
 * The auth service makes the FR-01 sign-up code, the number-change code and the reset code
 * (entry 121) and asks this endpoint to text it; the text goes through the SMS gateway's code
 * route. Nothing happens without a valid signature on the raw body (webhookSignature.js), and
 * each webhook id texts at most once, so a retried or replayed call never sends a second code.
 *
 * The code goes to `sms.phone`, the number the auth service says the code is for. On a number
 * change the account's own number is the old one, so it is used only when no change is
 * pending: a change code must never reach the old SIM, which would confirm a number it does
 * not hold.
 *
 * Logs say what happened and the last four digits only: never the code, the full number, the
 * secret or the payload. The test numbers of local development never reach this hook.
 */

export const CODE_TEXT =
  'Medify: your code is {otp}. Do not share it with anyone. Medify staff will never ask for it.'
export const REPLAY_WINDOW_MS = 10 * 60 * 1000
export const MAX_REMEMBERED_IDS = 1000
const OTP = /^\d{6,10}$/

const hookError = (httpCode, message) => ({ error: { http_code: httpCode, message } })
const tail = (number) => String(number).slice(-4)
/** Runs of four or more digits are masked: a gateway error could quote a number. */
const masked = (text) => String(text ?? '').replace(/\d{4,}/g, '[digits]').slice(0, 160)

const nonEmpty = (value) => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)

/** @returns {{ ok: true, phone: string, otp: string } | { ok: false, reason: string }} */
export function readHookPayload(raw) {
  let body
  try {
    body = JSON.parse(raw.toString('utf8'))
  } catch {
    return { ok: false, reason: 'not JSON' }
  }
  const sms = body?.sms
  if (sms === null || typeof sms !== 'object') return { ok: false, reason: 'no sms object' }
  const otp = nonEmpty(sms.otp)
  if (!otp || !OTP.test(otp)) return { ok: false, reason: 'no readable code' }

  const given = nonEmpty(sms.phone)
  if (!given && nonEmpty(body.user?.phone_change)) return { ok: false, reason: 'number change without its number' }
  const number = semaphoreNumber(given ?? nonEmpty(body.user?.phone))
  if (!number) return { ok: false, reason: 'not a Philippine mobile number' }
  return { ok: true, phone: `+${number}`, otp }
}

export function createSendSmsHook({ keys, sms, logger = console, clock = () => new Date() }) {
  if (!Array.isArray(keys) || keys.length === 0) throw new Error('The send-SMS hook needs SEND_SMS_HOOK_SECRET.')
  const handled = new Map()

  function forgetExpired(now) {
    for (const [id, until] of handled) {
      if (until > now && handled.size < MAX_REMEMBERED_IDS) break
      handled.delete(id)
    }
  }

  async function texted(target) {
    try {
      const answer = await sms.sendCode({ to: target.phone, code: target.otp, text: CODE_TEXT })
      return answer?.accepted === true ? { ok: true } : { ok: false, why: 'not accepted by the gateway' }
    } catch (error) {
      return { ok: false, why: `gateway error: ${masked(error instanceof Error ? error.message : error)}` }
    }
  }

  async function handle(req, res) {
    const now = clock().getTime()
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0)
    const check = verifyWebhook({
      keys,
      headers: (name) => req.get(name),
      rawBody: raw,
      nowSeconds: Math.floor(now / 1000),
    })
    if (!check.ok) {
      logger.warn(`[sms-hook] refused a request: ${check.reason}`)
      return res.status(401).json(hookError(401, 'Unauthorised.'))
    }

    const id = req.get('webhook-id')
    forgetExpired(now)
    if (handled.has(id)) {
      logger.info('[sms-hook] repeated request: the code is not texted again')
      return res.status(200).json({})
    }

    const target = readHookPayload(raw)
    if (!target.ok) {
      logger.warn(`[sms-hook] refused a signed request: ${target.reason}`)
      return res.status(400).json(hookError(400, 'The hook payload could not be read.'))
    }

    // Marked before the send, so a call arriving while this one is on its way texts nothing.
    handled.set(id, now + REPLAY_WINDOW_MS)
    const result = await texted(target)
    if (result.ok) {
      logger.info(`[sms-hook] code texted to the number ending ${tail(target.phone)}`)
      return res.status(200).json({})
    }
    handled.delete(id)
    logger.warn(`[sms-hook] code not texted to the number ending ${tail(target.phone)}: ${result.why}`)
    return res.status(500).json(hookError(500, 'The code could not be sent. Try again in a minute.'))
  }

  return async (req, res) => {
    try {
      await handle(req, res)
    } catch {
      logger.error('[sms-hook] unexpected failure')
      if (!res.headersSent) res.status(500).json(hookError(500, 'The code could not be sent. Try again in a minute.'))
    }
  }
}

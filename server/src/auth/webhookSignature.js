import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Standard Webhooks signatures, as the hosted auth service signs its HTTP hooks (it-17 D4).
 *
 * The signature is base64(HMAC-SHA256(key, `${webhook-id}.${webhook-timestamp}.${raw body}`)),
 * the key being the base64 part of the secret `v1,whsec_<base64>`. The header may hold several
 * `v1,<signature>` entries (the auth service joins them with ", "); one match is enough. Every
 * comparison is constant-time, and a timestamp more than five minutes away is refused, so a
 * captured request cannot be replayed later.
 *
 * No message here ever contains a secret, a signature or the body.
 */

export const DEFAULT_TOLERANCE_SECONDS = 300
const MIN_KEY_BYTES = 16
const SECRET = /^v1,whsec_([A-Za-z0-9+/]+={0,2})$/
const ENTRY = /(?:^|[\s,])v1,([A-Za-z0-9+/]+={0,2})/g
const TIMESTAMP = /^\d{1,11}$/
const MAX_ID_LENGTH = 200

/**
 * @param {string} value one secret, or several separated by spaces
 * @returns {Buffer[]} the keys
 */
export function parseHookSecrets(value) {
  const parts = String(value ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (parts.length === 0) throw new Error('SEND_SMS_HOOK_SECRET is empty.')
  return parts.map((part, index) => {
    const match = SECRET.exec(part)
    const key = match ? Buffer.from(match[1], 'base64') : null
    if (!key || key.length < MIN_KEY_BYTES) {
      throw new Error(
        `SEND_SMS_HOOK_SECRET (entry ${index + 1}) must be the "v1,whsec_..." secret the auth service generated.`,
      )
    }
    return key
  })
}

function header(headers, name) {
  const value = typeof headers === 'function' ? headers(name) : headers?.[name]
  return typeof value === 'string' && value !== '' ? value : null
}

function signatures(value) {
  const found = []
  for (const match of value.matchAll(ENTRY)) found.push(Buffer.from(match[1], 'base64'))
  return found
}

/**
 * @param {{ keys: Buffer[], headers: object | ((name: string) => string | undefined),
 *           rawBody: Buffer, nowSeconds: number, toleranceSeconds?: number }} input
 * @returns {{ ok: true } | { ok: false, reason: 'missing_headers' | 'bad_timestamp' | 'too_old' | 'too_new' | 'bad_signature' }}
 */
export function verifyWebhook({ keys, headers, rawBody, nowSeconds, toleranceSeconds = DEFAULT_TOLERANCE_SECONDS }) {
  const id = header(headers, 'webhook-id')
  const timestamp = header(headers, 'webhook-timestamp')
  const signature = header(headers, 'webhook-signature')
  if (!id || !timestamp || !signature || id.length > MAX_ID_LENGTH) return { ok: false, reason: 'missing_headers' }

  if (!TIMESTAMP.test(timestamp)) return { ok: false, reason: 'bad_timestamp' }
  const age = nowSeconds - Number(timestamp)
  if (age > toleranceSeconds) return { ok: false, reason: 'too_old' }
  if (age < -toleranceSeconds) return { ok: false, reason: 'too_new' }

  const given = signatures(signature)
  const content = Buffer.concat([Buffer.from(`${id}.${timestamp}.`), Buffer.from(rawBody ?? '')])
  for (const key of keys ?? []) {
    const expected = createHmac('sha256', key).update(content).digest()
    for (const candidate of given) {
      if (candidate.length === expected.length && timingSafeEqual(candidate, expected)) return { ok: true }
    }
  }
  return { ok: false, reason: 'bad_signature' }
}

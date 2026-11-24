import { createHmac } from 'node:crypto'
import { describe, expect, test } from 'vitest'

import { DEFAULT_TOLERANCE_SECONDS, parseHookSecrets, verifyWebhook } from './webhookSignature.js'

// The example published by Standard Webhooks / Svix: a vector this code did not produce.
const VECTOR = {
  secret: 'v1,whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw',
  id: 'msg_p5jXN8AQM9LWM0D4loKWxJek',
  timestamp: '1614265330',
  body: '{"test": 2432232314}',
  signature: 'v1,g0hM9SsE+OTPJTGt/tmIKtSyZlE3uFJELVlNIOLJ1OE=',
}
const NOW = 1614265330

const OTHER_SECRET = `v1,whsec_${Buffer.alloc(32, 7).toString('base64')}`

function sign(secret, id, timestamp, body) {
  const key = Buffer.from(secret.replace('v1,whsec_', ''), 'base64')
  return `v1,${createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64')}`
}

function check({ secret = VECTOR.secret, headers = {}, body = VECTOR.body, now = NOW } = {}) {
  return verifyWebhook({
    keys: parseHookSecrets(secret),
    headers: {
      'webhook-id': VECTOR.id,
      'webhook-timestamp': VECTOR.timestamp,
      'webhook-signature': VECTOR.signature,
      ...headers,
    },
    rawBody: Buffer.from(body),
    nowSeconds: now,
  })
}

describe('parseHookSecrets (it-17 D3, D4)', () => {
  test('reads the v1,whsec_ form into the decoded key', () => {
    const [key] = parseHookSecrets(VECTOR.secret)
    expect(key.equals(Buffer.from('MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw', 'base64'))).toBe(true)
  })

  test('reads several secrets separated by spaces (rotation)', () => {
    expect(parseHookSecrets(`${VECTOR.secret}  ${OTHER_SECRET}`)).toHaveLength(2)
  })

  test.each([
    ['empty', ''],
    ['no version', 'whsec_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'],
    ['an asymmetric key', 'v1a,whpk_MfKQ9r8GKYqrTwjUPD8ILPZIo2LaLaSw'],
    ['not base64', 'v1,whsec_not*base64!'],
    ['too short', `v1,whsec_${Buffer.alloc(8).toString('base64')}`],
  ])('refuses %s, without echoing the value', (_label, value) => {
    let message = ''
    try {
      parseHookSecrets(value)
    } catch (error) {
      message = error.message
    }
    expect(message).toMatch(/SEND_SMS_HOOK_SECRET/)
    if (value) expect(message).not.toContain(value.slice(9, 20) || value)
  })
})

describe('verifyWebhook (it-17 D4)', () => {
  test('accepts the published example', () => {
    expect(check()).toEqual({ ok: true })
  })

  test('accepts headers given as a getter, as Express gives them', () => {
    const headers = {
      'webhook-id': VECTOR.id,
      'webhook-timestamp': VECTOR.timestamp,
      'webhook-signature': VECTOR.signature,
    }
    const result = verifyWebhook({
      keys: parseHookSecrets(VECTOR.secret),
      headers: (name) => headers[name],
      rawBody: Buffer.from(VECTOR.body),
      nowSeconds: NOW,
    })
    expect(result).toEqual({ ok: true })
  })

  test('accepts the auth service\'s ", " separated list when one signature matches', () => {
    const list = `${sign(OTHER_SECRET, VECTOR.id, VECTOR.timestamp, VECTOR.body)}, ${VECTOR.signature}`
    expect(check({ headers: { 'webhook-signature': list } })).toEqual({ ok: true })
  })

  test('accepts a request signed with either of two rotated secrets', () => {
    expect(check({ secret: `${OTHER_SECRET} ${VECTOR.secret}` })).toEqual({ ok: true })
  })

  test.each([
    ['the wrong secret', { secret: OTHER_SECRET }],
    ['a changed body', { body: '{"test": 2432232315}' }],
    ['a changed id', { headers: { 'webhook-id': 'msg_other' } }],
    ['a changed timestamp', { headers: { 'webhook-timestamp': '1614265331' }, now: 1614265331 }],
    ['a signature of the wrong version', { headers: { 'webhook-signature': VECTOR.signature.replace('v1,', 'v2,') } }],
    ['a truncated signature', { headers: { 'webhook-signature': VECTOR.signature.slice(0, 20) } }],
    ['garbage', { headers: { 'webhook-signature': 'nonsense' } }],
  ])('refuses %s as bad_signature', (_label, input) => {
    expect(check(input)).toEqual({ ok: false, reason: 'bad_signature' })
  })

  test.each(['webhook-id', 'webhook-timestamp', 'webhook-signature'])('refuses a request without %s', (name) => {
    expect(check({ headers: { [name]: undefined } })).toEqual({ ok: false, reason: 'missing_headers' })
  })

  test.each(['soon', '1.5', '-1', '16142653300000'])('refuses the timestamp %s', (timestamp) => {
    expect(check({ headers: { 'webhook-timestamp': timestamp } })).toEqual({ ok: false, reason: 'bad_timestamp' })
  })

  test('allows five minutes either way, and not a second more', () => {
    expect(check({ now: NOW + DEFAULT_TOLERANCE_SECONDS })).toEqual({ ok: true })
    expect(check({ now: NOW - DEFAULT_TOLERANCE_SECONDS })).toEqual({ ok: true })
    expect(check({ now: NOW + DEFAULT_TOLERANCE_SECONDS + 1 })).toEqual({ ok: false, reason: 'too_old' })
    expect(check({ now: NOW - DEFAULT_TOLERANCE_SECONDS - 1 })).toEqual({ ok: false, reason: 'too_new' })
  })

  test('refuses when no key is configured', () => {
    const result = verifyWebhook({
      keys: [],
      headers: { 'webhook-id': VECTOR.id, 'webhook-timestamp': VECTOR.timestamp, 'webhook-signature': VECTOR.signature },
      rawBody: Buffer.from(VECTOR.body),
      nowSeconds: NOW,
    })
    expect(result).toEqual({ ok: false, reason: 'bad_signature' })
  })
})

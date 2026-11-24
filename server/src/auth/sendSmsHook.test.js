import { createHmac } from 'node:crypto'
import { afterEach, describe, expect, test } from 'vitest'

import { createApp } from '../app.js'
import { CODE_TEXT, createSendSmsHook } from './sendSmsHook.js'
import { parseHookSecrets } from './webhookSignature.js'

const SECRET = `v1,whsec_${Buffer.alloc(32, 3).toString('base64')}`
const WRONG = `v1,whsec_${Buffer.alloc(32, 4).toString('base64')}`
const OTP = '482913'

function payload({ phone = '639170000024', userPhone = '639170000024', phoneChange = '', otp = OTP } = {}) {
  return JSON.stringify({
    metadata: { uuid: 'x', time: '2026-11-24T09:00:00Z', name: 'send-sms' },
    user: { id: 'u-1', phone: userPhone, phone_change: phoneChange, role: 'authenticated' },
    sms: { otp, ...(phone === null ? {} : { phone }) },
  })
}

function signed(body, { secret = SECRET, id = `msg_${Math.random()}`, at = Math.floor(Date.now() / 1000) } = {}) {
  const key = Buffer.from(secret.replace('v1,whsec_', ''), 'base64')
  const signature = createHmac('sha256', key).update(`${id}.${at}.${body}`).digest('base64')
  return {
    'content-type': 'application/json',
    'webhook-id': id,
    'webhook-timestamp': String(at),
    'webhook-signature': `v1,${signature}`,
  }
}

function fakeSms(answer = { accepted: true, reference: 'r-1' }) {
  const calls = []
  return {
    calls,
    sendCode: async (input) => {
      calls.push(input)
      if (answer instanceof Error) throw answer
      return answer
    },
  }
}

function recordingLogger() {
  const lines = []
  const log = (line) => lines.push(String(line))
  return { lines, logger: { info: log, warn: log, error: log } }
}

const scheduler = { status: () => ({ running: false }), runOnce: async () => ({}) }
let server

async function start({ sms = fakeSms(), withHook = true } = {}) {
  const { lines, logger } = recordingLogger()
  const smsHook = withHook ? createSendSmsHook({ keys: parseHookSecrets(SECRET), sms, logger }) : null
  const app = createApp({ scheduler, smsHook, logger })
  server = await new Promise((resolve) => {
    const s = app.listen(0, '127.0.0.1', () => resolve(s))
  })
  const base = `http://127.0.0.1:${server.address().port}`
  const post = async (body, headers) => {
    const response = await fetch(`${base}/hooks/send-sms`, { method: 'POST', headers, body })
    return { status: response.status, type: response.headers.get('content-type'), json: await response.json() }
  }
  return { base, post, sms, lines }
}

afterEach(async () => {
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()))
  server = undefined
})

describe('the send-SMS hook (it-17 D5)', () => {
  test('a signed request texts the code once and answers 200 with JSON', async () => {
    const { post, sms } = await start()
    const body = payload()

    const answer = await post(body, signed(body))

    expect(answer).toEqual({ status: 200, type: expect.stringMatching(/^application\/json/), json: {} })
    expect(sms.calls).toEqual([{ to: '+639170000024', code: OTP, text: CODE_TEXT }])
  })

  test('the code text has the code slot, starts with Medify and fits one text', () => {
    expect(CODE_TEXT.startsWith('Medify:')).toBe(true)
    expect(CODE_TEXT).toContain('{otp}')
    expect(CODE_TEXT.replace('{otp}', '1234567890').length).toBeLessThanOrEqual(160)
  })

  test.each([
    ['unsigned', () => ({ 'content-type': 'application/json' })],
    ['signed with another secret', (body) => signed(body, { secret: WRONG })],
    ['signed six minutes ago', (body) => signed(body, { at: Math.floor(Date.now() / 1000) - 360 })],
    ['signed for another body', () => signed(payload({ otp: '111111' }))],
  ])('a request %s is refused 401 and nothing is texted', async (_label, headersFor) => {
    const { post, sms, lines } = await start()
    const body = payload()

    const answer = await post(body, headersFor(body))

    expect(answer.status).toBe(401)
    expect(answer.type).toMatch(/^application\/json/)
    expect(sms.calls).toHaveLength(0)
    expect(lines.join(' ')).not.toContain(OTP)
  })

  test('the same webhook id twice texts once (a retry or a replay never sends a second code)', async () => {
    const { post, sms } = await start()
    const body = payload()
    const headers = signed(body, { id: 'msg_same' })

    expect((await post(body, headers)).status).toBe(200)
    expect((await post(body, headers)).status).toBe(200)
    expect(sms.calls).toHaveLength(1)
  })

  test('after a failed send, the same id may try again', async () => {
    const sms = fakeSms({ accepted: false, reference: null })
    const { post } = await start({ sms })
    const body = payload()
    const headers = signed(body, { id: 'msg_retry' })

    expect((await post(body, headers)).status).toBe(500)
    expect((await post(body, headers)).status).toBe(500)
    expect(sms.calls).toHaveLength(2)
  })

  test('a number change texts the new number given by the auth service, never the old one', async () => {
    const { post, sms } = await start()
    const body = payload({ phone: '639170000099', userPhone: '639170000024', phoneChange: '639170000099' })
    expect((await post(body, signed(body))).status).toBe(200)
    expect(sms.calls[0].to).toBe('+639170000099')
  })

  test('without sms.phone, the account number is used only when no number change is pending', async () => {
    const { post, sms } = await start()
    const plain = payload({ phone: null })
    expect((await post(plain, signed(plain))).status).toBe(200)
    expect(sms.calls[0].to).toBe('+639170000024')

    const changing = payload({ phone: null, phoneChange: '639170000099' })
    expect((await post(changing, signed(changing))).status).toBe(400)
    expect(sms.calls).toHaveLength(1)
  })

  test.each([
    ['not JSON', 'not json'],
    ['no sms object', JSON.stringify({ user: { phone: '639170000024' } })],
    ['a code that is not 6 to 10 digits', payload({ otp: '12ab' })],
    ['a number that is not a Philippine mobile', payload({ phone: '14155550100' })],
  ])('a signed request with %s is refused 400 and nothing is texted', async (_label, body) => {
    const { post, sms } = await start()
    const answer = await post(body, signed(body))
    expect(answer.status).toBe(400)
    expect(answer.json.error.http_code).toBe(400)
    expect(sms.calls).toHaveLength(0)
  })

  test.each([
    ['not accepted', { accepted: false, reference: null }],
    ['a gateway error', new Error('Semaphore answered 503: the service is unavailable')],
  ])('a code %s answers 500 with the auth service\'s error shape', async (_label, outcome) => {
    const { post, lines } = await start({ sms: fakeSms(outcome) })
    const body = payload()

    const answer = await post(body, signed(body))

    expect(answer.status).toBe(500)
    expect(answer.json).toEqual({
      error: { http_code: 500, message: 'The code could not be sent. Try again in a minute.' },
    })
    expect(lines.some((line) => line.includes('ending 0024'))).toBe(true)
  })

  test('logs never hold the code, the full number, the secret or the payload', async () => {
    const { post, lines } = await start({ sms: fakeSms(new Error('failed for 639170000024')) })
    const body = payload()
    await post(body, signed(body))
    await post(body, signed(body, { secret: WRONG }))

    const all = lines.join('\n')
    expect(all).not.toContain(OTP)
    expect(all).not.toContain('639170000024')
    expect(all).not.toContain(SECRET.slice(9))
    expect(all).not.toContain('u-1')
  })

  test('an oversized body is refused before anything is read', async () => {
    const { post, sms } = await start()
    const body = 'x'.repeat(70 * 1024)
    const answer = await post(body, signed(body))
    expect(answer.status).toBe(413)
    expect(sms.calls).toHaveLength(0)
  })

  test('without a configured secret the route does not exist', async () => {
    const { post } = await start({ withHook: false })
    const body = payload()
    expect((await post(body, signed(body))).status).toBe(404)
  })

  test('the other routes are unchanged: /health and the JSON body of run-sweep', async () => {
    const { base } = await start()
    const health = await fetch(`${base}/health`)
    expect(health.status).toBe(200)
    const sweep = await fetch(`${base}/internal/run-sweep`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
    })
    expect([401, 503]).toContain(sweep.status)
  })
})

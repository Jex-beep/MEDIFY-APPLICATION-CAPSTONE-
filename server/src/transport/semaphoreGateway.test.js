import { describe, expect, test } from 'vitest'

import { PAUSE_AFTER_FAULT_MS, SEMAPHORE_BASE, createSemaphoreSmsGateway } from './semaphoreGateway.js'

const KEY = 'sk-test-0123456789abcdef'
const TO = '+639170000024'

const answer = (status = 'Pending', id = 777) =>
  JSON.stringify([{ message_id: id, recipient: '639170000024', status, network: 'Globe' }])

/** A fake fetch that records every call and answers from a list (the last answer repeats). */
function fakeFetch(...answers) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, init, form: new URLSearchParams(init.body) })
    const next = answers[Math.min(calls.length - 1, answers.length - 1)]
    if (typeof next === 'function') return next(init)
    if (next instanceof Error) throw next
    return new Response(next.body ?? '', { status: next.status ?? 200, headers: next.headers ?? {} })
  }
  return { calls, fetchImpl }
}

/** Never answers; rejects when the request is aborted, like fetch does. */
const hang = (init) =>
  new Promise((_resolve, reject) => {
    init.signal.addEventListener('abort', () => reject(init.signal.reason))
  })

function gateway(fetchImpl, options = {}) {
  let now = 1_000_000
  const clock = { advance: (ms) => (now += ms) }
  const sms = createSemaphoreSmsGateway({ apiKey: KEY, fetchImpl, clock: () => now, ...options })
  return { sms, clock }
}

async function errorOf(promise) {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('expected a rejection')
}

describe('the Semaphore driver (it-17 D1)', () => {
  test('needs an API key', () => {
    expect(() => createSemaphoreSmsGateway({ apiKey: '' })).toThrow(/SEMAPHORE_API_KEY/)
  })

  test('is a gateway that delivers', () => {
    const { sms } = gateway(fakeFetch({ body: answer() }).fetchImpl)
    expect(sms.name).toBe('semaphore')
    expect(sms.delivers).toBe(true)
  })

  test('posts a form to the messages route, with the key in the body only', async () => {
    const { calls, fetchImpl } = fakeFetch({ body: answer('Queued', 42) })
    const { sms } = gateway(fetchImpl)

    expect(await sms.send({ to: TO, body: 'Medify: hello' })).toEqual({ accepted: true, reference: '42' })

    expect(calls).toHaveLength(1)
    const [{ url, init, form }] = calls
    expect(url).toBe(`${SEMAPHORE_BASE}/messages`)
    expect(url).not.toContain(KEY)
    expect(init.method).toBe('POST')
    expect(init.headers['Content-Type']).toBe('application/x-www-form-urlencoded')
    expect(Object.fromEntries(form)).toEqual({ apikey: KEY, number: '639170000024', message: 'Medify: hello' })
  })

  test('sends the sender name only when one is set', async () => {
    const { calls, fetchImpl } = fakeFetch({ body: answer() })
    await gateway(fetchImpl, { senderName: 'Medify' }).sms.send({ to: TO, body: 'Medify: a' })
    expect(calls[0].form.get('sendername')).toBe('Medify')
  })

  test('uses the priority route when told to', async () => {
    const { calls, fetchImpl } = fakeFetch({ body: answer() })
    await gateway(fetchImpl, { route: 'priority' }).sms.send({ to: TO, body: 'Medify: a' })
    expect(calls[0].url).toBe(`${SEMAPHORE_BASE}/priority`)
  })

  test('refuses an unknown route at start-up', () => {
    expect(() => createSemaphoreSmsGateway({ apiKey: KEY, route: 'bulk' })).toThrow(/SEMAPHORE_ROUTE/)
  })

  test('a refusal (Failed) is final: not accepted, with the reference', async () => {
    const { sms } = gateway(fakeFetch({ body: answer('Failed', 9) }).fetchImpl)
    expect(await sms.send({ to: TO, body: 'Medify: a' })).toEqual({ accepted: false, reference: '9' })
  })

  test.each([
    ['a number that is not a Philippine mobile', '+14155550100', 'Medify: a'],
    ['a text Semaphore would drop silently', TO, 'TEST alert'],
    ['an empty text', TO, '   '],
  ])('%s is not accepted and nothing is sent', async (_label, to, body) => {
    const { calls, fetchImpl } = fakeFetch({ body: answer() })
    expect(await gateway(fetchImpl).sms.send({ to, body })).toEqual({ accepted: false, reference: null })
    expect(calls).toHaveLength(0)
  })

  test.each([
    ['a malformed answer', { body: 'OK' }, /could not be read/],
    ['a server error', { status: 500, body: 'oops' }, /500/],
    ['a refused key', { status: 401, body: '{"error":"bad key"}' }, /SEMAPHORE_API_KEY/],
    ['a network failure', new TypeError('fetch failed'), /could not be reached/],
  ])('%s throws, so the text is retried', async (_label, reply, pattern) => {
    const { sms } = gateway(fakeFetch(reply).fetchImpl)
    const error = await errorOf(sms.send({ to: TO, body: 'Medify: a' }))
    expect(error.message).toMatch(pattern)
    expect(error.message).not.toContain(KEY)
    expect(error.message).not.toContain('639170000024')
  })

  test('a request that takes too long is aborted and throws', async () => {
    const { sms } = gateway(fakeFetch(hang).fetchImpl, { timeoutMs: 20 })
    const error = await errorOf(sms.send({ to: TO, body: 'Medify: a' }))
    expect(error.message).toMatch(/did not answer within/)
  })

  test('after a fault the route pauses for 30 s, answering at once without a call', async () => {
    const { calls, fetchImpl } = fakeFetch({ status: 503, body: '' }, { body: answer() })
    const { sms, clock } = gateway(fetchImpl)

    await errorOf(sms.send({ to: TO, body: 'Medify: a' }))
    const paused = await errorOf(sms.send({ to: TO, body: 'Medify: b' }))
    expect(paused.message).toMatch(/paused/)
    expect(calls).toHaveLength(1)

    clock.advance(PAUSE_AFTER_FAULT_MS)
    expect(await sms.send({ to: TO, body: 'Medify: c' })).toEqual({ accepted: true, reference: '777' })
    expect(calls).toHaveLength(2)
  })

  test('after a 429 the route pauses for Retry-After seconds (at most 60)', async () => {
    const { calls, fetchImpl } = fakeFetch({ status: 429, headers: { 'Retry-After': '5' } }, { body: answer() })
    const { sms, clock } = gateway(fetchImpl)

    await errorOf(sms.send({ to: TO, body: 'Medify: a' }))
    clock.advance(4_999)
    await errorOf(sms.send({ to: TO, body: 'Medify: b' }))
    expect(calls).toHaveLength(1)
    clock.advance(1)
    expect((await sms.send({ to: TO, body: 'Medify: c' })).accepted).toBe(true)
  })

  test('a refusal or a malformed answer does not pause the route', async () => {
    const { calls, fetchImpl } = fakeFetch({ body: answer('Failed') }, { body: 'x' }, { body: answer() })
    const { sms } = gateway(fetchImpl)
    await sms.send({ to: TO, body: 'Medify: a' })
    await errorOf(sms.send({ to: TO, body: 'Medify: b' }))
    expect((await sms.send({ to: TO, body: 'Medify: c' })).accepted).toBe(true)
    expect(calls).toHaveLength(3)
  })
})

describe('codes through the OTP route (it-17 D1, D5)', () => {
  const text = 'Medify: your code is {otp}.'

  test('posts the code and the {otp} text to the OTP route', async () => {
    const { calls, fetchImpl } = fakeFetch({ body: answer('Pending', 5) })
    const { sms } = gateway(fetchImpl, { senderName: 'Medify' })

    expect(await sms.sendCode({ to: TO, code: '123456', text })).toEqual({ accepted: true, reference: '5' })
    expect(calls[0].url).toBe(`${SEMAPHORE_BASE}/otp`)
    expect(Object.fromEntries(calls[0].form)).toEqual({
      apikey: KEY,
      number: '639170000024',
      message: text,
      code: '123456',
      sendername: 'Medify',
    })
  })

  test('a busy message route does not hold up codes', async () => {
    const { calls, fetchImpl } = fakeFetch({ status: 503 }, { body: answer() })
    const { sms } = gateway(fetchImpl)
    await errorOf(sms.send({ to: TO, body: 'Medify: a' }))
    expect((await sms.sendCode({ to: TO, code: '123456', text })).accepted).toBe(true)
    expect(calls.map((c) => c.url)).toEqual([`${SEMAPHORE_BASE}/messages`, `${SEMAPHORE_BASE}/otp`])
  })

  test('uses its own, shorter timeout', async () => {
    const { sms } = gateway(fakeFetch(hang).fetchImpl, { timeoutMs: 10_000, codeTimeoutMs: 20 })
    const error = await errorOf(sms.sendCode({ to: TO, code: '123456', text }))
    expect(error.message).toMatch(/did not answer within/)
  })

  test.each([
    ['a code that is not digits', { code: '12ab56', text }],
    ['a text without {otp}', { code: '123456', text: 'Medify: your code.' }],
  ])('%s is a programming error', async (_label, input) => {
    const { calls, fetchImpl } = fakeFetch({ body: answer() })
    await expect(gateway(fetchImpl).sms.sendCode({ to: TO, ...input })).rejects.toThrow()
    expect(calls).toHaveLength(0)
  })

  test('a number that is not a Philippine mobile gets no code', async () => {
    const { calls, fetchImpl } = fakeFetch({ body: answer() })
    const result = await gateway(fetchImpl).sms.sendCode({ to: '+14155550100', code: '123456', text })
    expect(result).toEqual({ accepted: false, reference: null })
    expect(calls).toHaveLength(0)
  })
})

import { describe, expect, test } from 'vitest'

import { SemaphoreError, readSemaphoreAnswer, semaphoreNumber, startsWithTest } from './semaphoreAnswer.js'

/** The answer object as Semaphore documents it (OTP example; the send answer has the same fields). */
function documented(overrides = {}) {
  return {
    message_id: 12345,
    user_id: 54321,
    user: 'team@example.com',
    account_id: 987654,
    account: 'Medify',
    recipient: '639170000024',
    message: 'Medify: a dose is due.',
    sender_name: 'Medify',
    network: 'Globe',
    status: 'Pending',
    type: 'Single',
    source: 'Api',
    created_at: '2026-11-24 09:00:00',
    updated_at: '2026-11-24 09:00:00',
    ...overrides,
  }
}

const json = (value) => JSON.stringify(value)

function thrown(fn) {
  try {
    fn()
  } catch (error) {
    return error
  }
  throw new Error('expected a throw')
}

describe('readSemaphoreAnswer (it-17 D2)', () => {
  test.each(['Queued', 'Pending', 'Sent', 'queued', 'PENDING', 'sent'])(
    'status %s with a message id is accepted, with the id as the reference',
    (status) => {
      expect(readSemaphoreAnswer(200, json([documented({ status })]))).toEqual({
        accepted: true,
        reference: '12345',
      })
    },
  )

  test('a string message id is kept as given', () => {
    expect(readSemaphoreAnswer(200, json([documented({ message_id: 'abc-1' })]))).toEqual({
      accepted: true,
      reference: 'abc-1',
    })
  })

  test.each(['Failed', 'Refunded', 'failed'])('status %s is a final refusal, never accepted', (status) => {
    expect(readSemaphoreAnswer(200, json([documented({ status })]))).toEqual({
      accepted: false,
      reference: '12345',
    })
  })

  test.each([
    ['not JSON', 'OK'],
    ['an empty body', ''],
    ['an empty array', json([])],
    ['two answers for one number', json([documented(), documented({ message_id: 2 })])],
    ['an unknown status', json([documented({ status: 'Scheduled' })])],
    ['no status', json([documented({ status: undefined })])],
    ['no message id', json([documented({ message_id: undefined })])],
    ['an empty message id', json([documented({ message_id: '' })])],
    ['a null element', json([null])],
    ['a bare object', json(documented())],
  ])('%s is unreadable: an error, never accepted', (_label, body) => {
    const error = thrown(() => readSemaphoreAnswer(200, body))
    expect(error).toBeInstanceOf(SemaphoreError)
    expect(error.kind).toBe('unreadable')
  })

  test('an object answer is named by its field names only, never their values', () => {
    const body = json({ number: ['The number 639170000024 is invalid.'], apikey: ['secret-key-value'] })
    const error = thrown(() => readSemaphoreAnswer(200, body))
    expect(error.kind).toBe('unreadable')
    expect(error.message).toContain('number')
    expect(error.message).toContain('apikey')
    expect(error.message).not.toContain('639170000024')
    expect(error.message).not.toContain('secret-key-value')
  })

  test.each([
    [429, 'rate_limited'],
    [401, 'refused_key'],
    [403, 'refused_key'],
    [500, 'unavailable'],
    [502, 'unavailable'],
    [503, 'unavailable'],
    [404, 'unreadable'],
    [422, 'unreadable'],
    [302, 'unreadable'],
  ])('HTTP %i is an error of kind %s, whatever the body says', (status, kind) => {
    const error = thrown(() => readSemaphoreAnswer(status, json([documented({ status: 'Queued' })])))
    expect(error).toBeInstanceOf(SemaphoreError)
    expect(error.kind).toBe(kind)
    expect(error.message).toContain(String(status))
  })

  test('the body of an error answer is never quoted', () => {
    const error = thrown(() => readSemaphoreAnswer(422, 'number 09170000024 rejected for key abc123'))
    expect(error.message).not.toMatch(/0917|abc123/)
  })
})

describe('semaphoreNumber', () => {
  test.each([
    ['+639170000024', '639170000024'],
    ['639170000024', '639170000024'],
    ['09170000024', '639170000024'],
    ['+63 917 000 0024', '639170000024'],
    ['0917-000-0024', '639170000024'],
  ])('%s is sent as %s', (input, expected) => {
    expect(semaphoreNumber(input)).toBe(expected)
  })

  test.each(['+6328123456', '+14155550100', '0917000002', '6391700000245', '', null, undefined, 'abc'])(
    '%s is not a Philippine mobile number',
    (input) => {
      expect(semaphoreNumber(input)).toBeNull()
    },
  )
})

describe('startsWithTest (Semaphore drops such texts silently)', () => {
  // Whether "Testing" counts as the word is not documented, so any text that starts with those
  // four letters is caught. Medify's own texts all start with "Medify:".
  test.each(['TEST alert', 'test', 'Test: hello', '  TEST', 'test.', 'Testing'])('%s is caught', (body) => {
    expect(startsWithTest(body)).toBe(true)
  })

  test.each(['Medify: a test alert', 'Medify: TEST', 'Tes', '', null])('%s is fine', (body) => {
    expect(startsWithTest(body)).toBe(false)
  })
})

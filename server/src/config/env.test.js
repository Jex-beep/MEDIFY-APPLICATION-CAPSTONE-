import { describe, expect, test } from 'vitest'

import { readEnv } from './env.js'

const base = { SUPABASE_URL: 'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY: 'service-key' }
const SECRET = `v1,whsec_${Buffer.alloc(32, 5).toString('base64')}`

describe('readEnv: SMS and the send-SMS hook (it-17 D3)', () => {
  test('defaults: the log driver, the regular route, no sender name, no hook', () => {
    const { ok, env } = readEnv(base)
    expect(ok).toBe(true)
    expect(env).toMatchObject({
      smsDriver: 'log',
      semaphore: { apiKey: null, senderName: null, route: 'regular' },
      smsHookKeys: null,
    })
  })

  test('the Semaphore driver needs its key, and the refusal names the setting only', () => {
    const result = readEnv({ ...base, SMS_DRIVER: 'semaphore', SEMAPHORE_API_KEY: '  ' })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual(['SEMAPHORE_API_KEY'])
    expect(result.message).toContain('SEMAPHORE_API_KEY')
  })

  test('reads the key, the sender name and the route', () => {
    const { env } = readEnv({
      ...base,
      SMS_DRIVER: 'semaphore',
      SEMAPHORE_API_KEY: ' key-123 ',
      SEMAPHORE_SENDER_NAME: 'Medify',
      SEMAPHORE_ROUTE: 'priority',
    })
    expect(env.semaphore).toEqual({ apiKey: 'key-123', senderName: 'Medify', route: 'priority' })
  })

  test.each([
    ['SEMAPHORE_ROUTE', 'bulk'],
    ['SEMAPHORE_SENDER_NAME', 'A name far too long'],
    ['SEMAPHORE_SENDER_NAME', 'Med!fy'],
  ])('refuses %s=%s', (name, value) => {
    const result = readEnv({ ...base, [name]: value })
    expect(result.ok).toBe(false)
    expect(result.invalid).toEqual([name])
    expect(result.message).toContain(name)
  })

  test('reads the hook secret into keys', () => {
    const { env } = readEnv({ ...base, SEND_SMS_HOOK_SECRET: SECRET })
    expect(env.smsHookKeys).toHaveLength(1)
    expect(Buffer.isBuffer(env.smsHookKeys[0])).toBe(true)
  })

  test('refuses a malformed hook secret without echoing it', () => {
    const value = 'v1,whsec_short'
    const result = readEnv({ ...base, SEND_SMS_HOOK_SECRET: value })
    expect(result.ok).toBe(false)
    expect(result.invalid).toEqual(['SEND_SMS_HOOK_SECRET'])
    expect(result.message).not.toContain('short')
  })

  test('an empty hook secret means no hook', () => {
    expect(readEnv({ ...base, SEND_SMS_HOOK_SECRET: '' }).env.smsHookKeys).toBeNull()
  })

  test('missing database settings are still reported first', () => {
    const result = readEnv({ SMS_DRIVER: 'semaphore' })
    expect(result.ok).toBe(false)
    expect(result.missing).toEqual(['SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'SEMAPHORE_API_KEY'])
  })
})

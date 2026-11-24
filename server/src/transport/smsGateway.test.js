import { describe, expect, test } from 'vitest'

import { createSmsGateway } from './smsGateway.js'

function recordingLogger() {
  const lines = []
  const log = (line) => lines.push(line)
  return { lines, logger: { info: log, warn: log, error: log } }
}

describe('the SMS gateway (it-12 D7)', () => {
  test('the log driver accepts nothing by default: a log line is not a delivered text', async () => {
    const { logger } = recordingLogger()
    const sms = createSmsGateway('log', { logger })

    expect(sms.delivers).toBe(false)
    expect(await sms.send({ to: '+639170000024', body: 'hello' })).toEqual({ accepted: false, reference: null })
    expect(sms.inspect()).toHaveLength(1)
  })

  test('the log driver accepts, with a reference, only when told to for local testing', async () => {
    const { logger } = recordingLogger()
    const sms = createSmsGateway('log', { logger, countsAsSent: true })

    expect(sms.delivers).toBe(true)
    expect(await sms.send({ to: '+639170000024', body: 'a' })).toEqual({ accepted: true, reference: 'log-1' })
    expect(await sms.send({ to: '+639170000025', body: 'b' })).toEqual({ accepted: true, reference: 'log-2' })
  })

  test('the log line shows the last four digits only', async () => {
    const { lines, logger } = recordingLogger()
    await createSmsGateway('log', { logger }).send({ to: '+639170000024', body: 'the text' })

    expect(lines).toEqual(['[sms:log] would text the number ending 0024: the text'])
    expect(lines.join('\n')).not.toContain('639170000024')
  })

  test('the Semaphore driver is built with its key, and refuses to start without one (it-17 D6)', () => {
    expect(() => createSmsGateway('semaphore')).toThrow(/SEMAPHORE_API_KEY/)
    const sms = createSmsGateway('semaphore', { apiKey: 'k', fetchImpl: async () => new Response('[]') })
    expect(sms.name).toBe('semaphore')
    expect(sms.delivers).toBe(true)
    expect(typeof sms.sendCode).toBe('function')
  })

  test('the log driver never records or logs a code, and accepts none by default', async () => {
    const { lines, logger } = recordingLogger()
    const sms = createSmsGateway('log', { logger })

    const result = await sms.sendCode({ to: '+639170000024', code: '482913', text: 'Medify: your code is {otp}.' })

    expect(result).toEqual({ accepted: false, reference: null })
    expect(lines).toEqual(['[sms:log] would text a sign-in code to the number ending 0024'])
    expect(JSON.stringify(sms.inspect())).not.toContain('482913')
    expect(lines.join(' ')).not.toContain('482913')
  })

  test('the log driver accepts a code only when told to for local testing', async () => {
    const { logger } = recordingLogger()
    const sms = createSmsGateway('log', { logger, countsAsSent: true })
    const result = await sms.sendCode({ to: '+639170000024', code: '482913', text: 'x {otp}' })
    expect(result).toEqual({ accepted: true, reference: 'log-1' })
  })

  test('an unknown driver is refused at start-up', () => {
    expect(() => createSmsGateway('twilio')).toThrow(/Unknown SMS_DRIVER/)
  })
})

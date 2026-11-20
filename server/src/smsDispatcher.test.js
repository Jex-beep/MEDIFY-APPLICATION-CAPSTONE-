import { describe, expect, test } from 'vitest'

import { SMS_BATCH, createSmsDispatcher } from './smsDispatcher.js'
import { createLogSmsGateway } from './transport/smsGateway.js'

const NOW = new Date('2026-09-14T12:00:30.000Z')
const LATER = new Date('2026-09-14T12:00:31.000Z')

const PROMPT = {
  id: 'sms-1',
  kind: 'due_prompt',
  attempt: 1,
  phone: '639170000001',
  notice_kind: null,
  timezone: 'Asia/Manila',
  payload: {
    primary_name: 'Rosa',
    medication_name: 'Metformin',
    dosage: '500 mg',
    scheduled_for: '2026-09-14T12:00:00.000Z',
    schedule_kind: 'clock',
    window_name: null,
  },
}

const ALERT = {
  ...PROMPT,
  id: 'sms-2',
  kind: 'companion_alert',
  phone: '639170000002',
  notice_kind: 'dose_not_confirmed',
  payload: { ...PROMPT.payload, stage: 1, unverified: false },
}

function fakeRepo(batch) {
  const claims = []
  const records = []
  return {
    claims,
    records,
    async claimSmsBatch(now, limit) {
      claims.push({ now, limit })
      return typeof batch === 'function' ? batch() : batch
    },
    async recordSmsResult(result, now) {
      records.push({ ...result, now })
      return { recorded: true }
    },
  }
}

function gateway(answer) {
  const sent = []
  return {
    name: 'fake',
    delivers: true,
    sent,
    async send(message) {
      sent.push(message)
      if (answer instanceof Error) throw answer
      return typeof answer === 'function' ? answer(message) : answer
    },
  }
}

function capturingLogger() {
  const lines = []
  const push = (line) => lines.push(String(line))
  return { lines, info: push, warn: push, error: push }
}

function setup(batch, answer, logger = capturingLogger()) {
  const repo = fakeRepo(batch)
  const sms = gateway(answer)
  const dispatcher = createSmsDispatcher({ repo, sms, logger, clock: () => LATER })
  return { repo, sms, dispatcher, logger }
}

describe('handing texts to the gateway (it-13 D8)', () => {
  test('claims one batch with the run time and sends each text to its number', async () => {
    const { repo, sms, dispatcher } = setup([PROMPT, ALERT], { accepted: true, reference: 'ref' })

    await dispatcher.dispatch(NOW)

    expect(repo.claims).toEqual([{ now: NOW, limit: SMS_BATCH }])
    expect(sms.sent.map((m) => m.to)).toEqual(['639170000001', '639170000002'])
    expect(sms.sent[0].body).toBe(
      'Medify: Metformin 500 mg is due at 8:00 pm. Open Medify to confirm when you have taken it.',
    )
    expect(sms.sent[1].body).toMatch(/^Medify: Rosa hasn't confirmed Metformin\./)
  })

  test('an accepted text is recorded with its reference and the time after the answer', async () => {
    const { repo, dispatcher } = setup([PROMPT], { accepted: true, reference: 'ref-9' })

    const summary = await dispatcher.dispatch(NOW)

    expect(repo.records).toEqual([
      { id: 'sms-1', attempt: 1, outcome: 'accepted', gateway: 'fake', reference: 'ref-9', error: null, now: LATER },
    ])
    expect(summary).toEqual({ claimed: 1, accepted: 1, notAccepted: 0, errors: 0 })
  })

  test('a text the gateway did not accept is recorded as not accepted (final)', async () => {
    const { repo, dispatcher } = setup([PROMPT], { accepted: false, reference: null })

    const summary = await dispatcher.dispatch(NOW)

    expect(repo.records[0]).toMatchObject({ outcome: 'not_accepted', reference: null })
    expect(summary.notAccepted).toBe(1)
  })

  test('a gateway error is recorded as an error, so the next pass tries again', async () => {
    const { repo, dispatcher } = setup([PROMPT], new Error('timeout'))

    const summary = await dispatcher.dispatch(NOW)

    expect(repo.records[0]).toMatchObject({ outcome: 'error', error: 'timeout', reference: null })
    expect(summary.errors).toBe(1)
  })

  test('a text that cannot be built is never sent, and is recorded as an error', async () => {
    const broken = { ...PROMPT, payload: { ...PROMPT.payload, medication_name: '' } }
    const { repo, sms, dispatcher } = setup([broken], { accepted: true, reference: 'r' })

    await dispatcher.dispatch(NOW)

    expect(sms.sent).toHaveLength(0)
    expect(repo.records[0]).toMatchObject({ outcome: 'error' })
    expect(repo.records[0].error).toMatch(/medication_name/)
  })

  test('one text failing never stops the others', async () => {
    const answer = (message) => {
      if (message.to === '639170000001') throw new Error('boom')
      return { accepted: true, reference: 'ok' }
    }
    const { repo, dispatcher } = setup([PROMPT, ALERT], answer)

    const summary = await dispatcher.dispatch(NOW)

    expect(repo.records.map((r) => r.outcome)).toEqual(['error', 'accepted'])
    expect(summary).toEqual({ claimed: 2, accepted: 1, notAccepted: 0, errors: 1 })
  })

  test('a failing record is counted and does not stop the batch', async () => {
    const repo = fakeRepo([PROMPT, ALERT])
    let first = true
    repo.recordSmsResult = async () => {
      if (first) {
        first = false
        throw new Error('db down')
      }
      return { recorded: true }
    }
    const dispatcher = createSmsDispatcher({
      repo, sms: gateway({ accepted: true, reference: 'r' }), logger: capturingLogger(), clock: () => LATER,
    })

    const summary = await dispatcher.dispatch(NOW)

    expect(summary.claimed).toBe(2)
    expect(summary.errors).toBe(1)
    expect(summary.accepted).toBe(1)
  })

  test('nothing claimed, nothing sent and nothing logged', async () => {
    const { sms, dispatcher, logger } = setup([], { accepted: true })

    expect(await dispatcher.dispatch(NOW)).toEqual({ claimed: 0, accepted: 0, notAccepted: 0, errors: 0 })
    expect(sms.sent).toHaveLength(0)
    expect(logger.lines).toHaveLength(0)
  })

  test('a batch that is not a list is treated as empty', async () => {
    const { dispatcher } = setup(null, { accepted: true })
    expect((await dispatcher.dispatch(NOW)).claimed).toBe(0)
  })

  test('a number in a gateway error is never recorded', async () => {
    const { repo, dispatcher } = setup([PROMPT], new Error('invalid number 639170000001 (+63 917 000 0001)'))

    await dispatcher.dispatch(NOW)

    expect(repo.records[0].error).not.toMatch(/\d{4,}/)
    expect(repo.records[0].error).toContain('[number]')
  })

  test('the dispatcher logs counts only: no number, no medicine, no person', async () => {
    const { dispatcher, logger } = setup([PROMPT, ALERT], new Error('gateway said 639170000001 failed'))

    await dispatcher.dispatch(NOW)

    const all = logger.lines.join('\n')
    expect(all).toMatch(/2/)
    expect(all).not.toMatch(/6391700000|Metformin|Rosa/)
  })

  test('with the log gateway (default) every text is logged by its last four digits and recorded not accepted', async () => {
    const gatewayLogger = capturingLogger()
    const repo = fakeRepo([PROMPT])
    const sms = createLogSmsGateway({ logger: gatewayLogger })
    const dispatcher = createSmsDispatcher({ repo, sms, logger: capturingLogger(), clock: () => LATER })

    await dispatcher.dispatch(NOW)

    expect(gatewayLogger.lines[0]).toContain('ending 0001')
    expect(gatewayLogger.lines[0]).not.toContain('639170000001')
    expect(repo.records[0]).toMatchObject({ outcome: 'not_accepted', gateway: 'log' })
  })
})

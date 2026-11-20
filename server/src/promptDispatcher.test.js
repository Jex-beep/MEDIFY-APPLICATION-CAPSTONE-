import { describe, expect, test } from 'vitest'

import { buildPromptPayload, createPromptDispatcher } from './promptDispatcher.js'
import {
  createFakeRepo,
  createFakeTransport,
  makeSchedulerRow,
  silentLogger,
} from './test/fakes.js'

const DUE = new Date('2026-09-14T08:00:00.000Z')
const at = (minutes) => new Date(DUE.getTime() + minutes * 60_000)

function setup({ rows, devices, failWith } = {}) {
  const repo = createFakeRepo({
    doses: rows ?? [makeSchedulerRow()],
    devices: devices ?? { rosa: [{ fcm_token: 'tok-rosa', platform: 'android' }] },
  })
  const transport = createFakeTransport({ failWith })
  const dispatcher = createPromptDispatcher({ repo, transport, logger: silentLogger })
  return { repo, transport, dispatcher }
}

describe('due-dose prompts', () => {
  test('a dose that has fallen due is prompted', async () => {
    const { transport, dispatcher } = setup()

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(0))

    expect(summary.sent).toBe(1)
    expect(transport.sent[0].tokens).toEqual(['tok-rosa'])
  })

  test('a dose not yet due is not prompted', async () => {
    const { transport, dispatcher } = setup()

    await dispatcher.dispatch([makeSchedulerRow()], at(-1))

    expect(transport.sent).toHaveLength(0)
  })

  test('the prompt goes to the primary user, not to anyone else', async () => {
    const { transport, dispatcher } = setup()

    await dispatcher.dispatch([makeSchedulerRow()], at(0))

    expect(transport.sent[0].tokens).toEqual(['tok-rosa'])
  })
})

describe('doses the user has already dealt with', () => {
  test('a confirmed dose is not prompted', async () => {
    const row = makeSchedulerRow({ status: 'confirmed' })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(0))

    expect(transport.sent).toHaveLength(0)
  })

  test('a deliberately skipped dose is not prompted', async () => {
    // FR-29. Prompting for a dose the user has already dealt with is precisely
    // the alert fatigue this design sets out to avoid.
    const row = makeSchedulerRow({ status: 'skipped' })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(0))

    expect(transport.sent).toHaveLength(0)
  })

  test('a dose already prompted is not prompted again', async () => {
    const row = makeSchedulerRow({ prompt_sent: true })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(30))

    expect(transport.sent).toHaveLength(0)
  })

  test('repeated passes over the same due dose send exactly one prompt', async () => {
    // The cron fires every minute; without the claim this would prompt on
    // every pass until the dose left the window.
    const row = makeSchedulerRow()
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(0))
    await dispatcher.dispatch([row], at(1))
    await dispatcher.dispatch([row], at(2))

    expect(transport.sent).toHaveLength(1)
  })
})

describe('past the grace deadline (it-13 C87)', () => {
  test('a dose whose grace has ended is not asked about: the companion alert has taken over', async () => {
    const row = makeSchedulerRow()
    const { transport, dispatcher } = setup({ rows: [row] })

    const summary = await dispatcher.dispatch([row], at(15))

    expect(summary.considered).toBe(0)
    expect(transport.sent).toHaveLength(0)
  })

  test('one minute before the deadline it still is', async () => {
    const row = makeSchedulerRow()
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(14))

    expect(transport.sent).toHaveLength(1)
  })

  test('a claim the database refuses (guard running, already sent) sends nothing', async () => {
    const row = makeSchedulerRow()
    const repo = createFakeRepo({ doses: [row], devices: { rosa: [{ fcm_token: 't', platform: 'android' }] } })
    repo.claimPrompt = async () => false
    const transport = createFakeTransport()
    const dispatcher = createPromptDispatcher({ repo, transport, logger: silentLogger })

    const summary = await dispatcher.dispatch([row], at(0))

    expect(summary.skipped).toBe(1)
    expect(transport.sent).toHaveLength(0)
  })
})

describe('when there is nowhere to send', () => {
  test('a user with no registered device is recorded as failed', async () => {
    const { repo, dispatcher } = setup({ devices: {} })

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(0))

    expect(summary.failed).toBe(1)
    expect(repo.calls.promptDelivery[0].status).toBe('failed')
  })

  test('a send failure is recorded rather than swallowed', async () => {
    const { repo, dispatcher } = setup({ failWith: 'network unreachable' })

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(0))

    expect(summary.failed).toBe(1)
    expect(repo.calls.promptDelivery[0].status).toBe('failed')
  })
})

describe('buildPromptPayload', () => {
  test('names the medication, because this is the user’s own device', () => {
    // The withholding that governs a companion alert does not apply to the
    // user's own prompt: one that did not say what to take would be useless
    // to somebody on several medications.
    const payload = buildPromptPayload(makeSchedulerRow())

    expect(payload.body).toMatch(/metformin/i)
  })

  test('carries the dose id so the app can open the right confirmation', () => {
    // FR-28: acting on the notification opens the confirmation control for
    // that dose. The record is still created only by the user confirming.
    const payload = buildPromptPayload(makeSchedulerRow())

    expect(payload.data.doseEventId).toBe('dose-1')
    expect(payload.data.kind).toBe('due_dose')
  })
})

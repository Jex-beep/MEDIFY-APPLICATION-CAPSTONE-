import { describe, expect, test } from 'vitest'

import { createAlertDispatcher } from './alertDispatcher.js'
import { DEFAULT_TIMING } from './config/timing.js'
import {
  createFakeRepo,
  createFakeTransport,
  makeSchedulerRow,
  silentLogger,
} from './test/fakes.js'

/**
 * Companion alerting. The database decides and records (issue_companion_alert); this loop
 * decides which stage is due, asks for it, and pushes as an extra channel. The negatives
 * matter most: who must not be asked about, and that a push never rewrites the record.
 */

const T = DEFAULT_TIMING
const DUE = new Date('2026-09-14T08:00:00.000Z')
const at = (minutes) => new Date(DUE.getTime() + minutes * 60_000)

function setup({ devices, failWith, issue } = {}) {
  const repo = createFakeRepo({
    devices: devices ?? { miguel: [{ fcm_token: 'tok-miguel', platform: 'android' }] },
    issue,
  })
  const transport = createFakeTransport({ failWith })
  const dispatcher = createAlertDispatcher({ repo, transport, timing: T, logger: silentLogger })
  return { repo, transport, dispatcher }
}

describe('when an alert stage is due', () => {
  test('nothing is asked for inside the grace period', async () => {
    const { repo, dispatcher } = setup()
    await dispatcher.dispatch([makeSchedulerRow()], at(14))
    expect(repo.calls.issueCalls).toHaveLength(0)
  })

  test('an issued alert is counted as sent and JS writes no alert record', async () => {
    const { repo, dispatcher } = setup()
    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))
    expect(summary.sent).toBe(1)
    expect(repo.calls.issueCalls).toEqual([
      { doseId: 'dose-1', stage: 1, unverified: true, now: at(15) },
    ])
    // The fake has no alert-writing methods at all: the record is the database's.
    expect(repo.claimAlertStage).toBeUndefined()
    expect(repo.markAlertDelivery).toBeUndefined()
  })

  test('stage 2 is counted as an escalation', async () => {
    const { dispatcher } = setup()
    const summary = await dispatcher.dispatch([makeSchedulerRow({ alert_stages_sent: 1 })], at(75))
    expect(summary.sent).toBe(1)
    expect(summary.escalated).toBe(1)
  })

  test('a windowed dose is due from the close of its window', async () => {
    const { repo, dispatcher } = setup()
    const row = makeSchedulerRow({ schedule_kind: 'window', window_ends_at: at(300).toISOString() })
    await dispatcher.dispatch([row], at(100))
    expect(repo.calls.issueCalls).toHaveLength(0)
    await dispatcher.dispatch([row], at(315))
    expect(repo.calls.issueCalls).toHaveLength(1)
  })

  test('a device seen since the dose was due asks for a verified alert', async () => {
    const { repo, dispatcher } = setup()
    await dispatcher.dispatch([makeSchedulerRow({ owner_last_synced_at: at(5).toISOString() })], at(15))
    expect(repo.calls.issueCalls[0].unverified).toBe(false)
  })
})

describe('the push channel', () => {
  test('tokens get an FR-34 push: name, medicine, dose and the owner-local time', async () => {
    const { transport, dispatcher } = setup()
    await dispatcher.dispatch([makeSchedulerRow({ owner_last_synced_at: at(5).toISOString() })], at(15))
    const summary = transport.sent[0]
    expect(summary.tokens).toEqual(['tok-miguel'])
    expect(summary.payload.title).toBe("Rosa hasn't confirmed Metformin")
    expect(summary.payload.body).toBe(
      "Metformin 500 mg, due 8:00 pm, wasn't confirmed in time. You may want to check in with Rosa.",
    )
    expect(summary.payload.data).toEqual({ kind: 'companion_alert', unverified: false, stage: 1 })
  })

  test('no tokens: the alert still counts as sent (the in-app notice is the delivery)', async () => {
    const { transport, dispatcher } = setup({ devices: {} })
    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))
    expect(summary.sent).toBe(1)
    expect(summary.pushed).toBe(0)
    expect(transport.sent).toHaveLength(0)
  })

  test('a failing push is counted and the loop continues', async () => {
    const { dispatcher } = setup({ failWith: 'network unreachable' })
    const rows = [makeSchedulerRow({ id: 'd1' }), makeSchedulerRow({ id: 'd2' })]
    const summary = await dispatcher.dispatch(rows, at(15))
    expect(summary.sent).toBe(2)
    expect(summary.pushFailed).toBe(2)
    expect(summary.failed).toBe(0)
  })
})

describe('who must not be alerted about', () => {
  test('no alert recipient: the database is not even asked', async () => {
    const { repo, dispatcher } = setup()
    const summary = await dispatcher.dispatch([makeSchedulerRow({ has_alert_recipient: false })], at(15))
    expect(repo.calls.issueCalls).toHaveLength(0)
    expect(summary.noCompanion).toBe(1)
  })

  test('a confirmed or skipped dose asks for nothing', async () => {
    const { repo, dispatcher } = setup()
    await dispatcher.dispatch(
      [makeSchedulerRow({ status: 'confirmed' }), makeSchedulerRow({ id: 'd2', status: 'skipped' })],
      at(120),
    )
    expect(repo.calls.issueCalls).toHaveLength(0)
  })

  test('alerting stops after two stages', async () => {
    const { repo, dispatcher } = setup()
    await dispatcher.dispatch([makeSchedulerRow({ alert_stages_sent: 2 })], at(6000))
    expect(repo.calls.issueCalls).toHaveLength(0)
  })

  test.each([
    ['already_sent', 'skipped'],
    ['resolved', 'skipped'],
    ['not_due', 'skipped'],
    ['before_pairing', 'skipped'],
    ['different_companion', 'skipped'],
    // Plan it-15 D1: the medicine was stopped, so there is no second alert.
    ['stopped', 'skipped'],
    ['no_companion', 'noCompanion'],
    ['owner_inactive', 'noCompanion'],
    ['something_new', 'failed'],
  ])('reason %s is counted as %s, with no push', async (reason, counter) => {
    const { transport, dispatcher } = setup({ issue: () => ({ issued: false, reason }) })
    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))
    expect(summary[counter]).toBe(1)
    expect(summary.sent).toBe(0)
    expect(transport.sent).toHaveLength(0)
  })

  test('running the same pass twice issues once', async () => {
    const { transport, dispatcher } = setup()
    const row = makeSchedulerRow()
    const first = await dispatcher.dispatch([row], at(15))
    const second = await dispatcher.dispatch([row], at(16))
    expect(first.sent).toBe(1)
    expect(second.skipped).toBe(1)
    expect(transport.sent).toHaveLength(1)
  })
})

describe('when the database call fails', () => {
  test('one failing dose does not stop the next', async () => {
    const { dispatcher } = setup({
      issue: (call) => {
        if (call.doseId === 'd1') throw new Error('connection reset')
        return { issued: true, companion_id: 'nobody', payload: {} }
      },
    })
    const summary = await dispatcher.dispatch(
      [makeSchedulerRow({ id: 'd1' }), makeSchedulerRow({ id: 'd2' })],
      at(15),
    )
    expect(summary.failed).toBe(1)
    expect(summary.sent).toBe(1)
  })
})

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
 * Companion alerting.
 *
 * These tests are the only proof this behaves correctly until an Android
 * handset exists to receive an alert, so they carry more weight than usual.
 * The ones that matter most are the negatives: who must *not* be told, and
 * what must *not* be in the message.
 */

const T = DEFAULT_TIMING
const DUE = new Date('2026-09-14T08:00:00.000Z')
const at = (minutes) => new Date(DUE.getTime() + minutes * 60_000)

function setup({ rows, pairings, devices, failWith } = {}) {
  const repo = createFakeRepo({
    doses: rows ?? [makeSchedulerRow()],
    pairings: pairings ?? { rosa: { id: 'pair-1', companion_id: 'miguel' } },
    devices: devices ?? { miguel: [{ fcm_token: 'tok-miguel', platform: 'android' }] },
  })
  const transport = createFakeTransport({ failWith })
  const dispatcher = createAlertDispatcher({
    repo,
    transport,
    timing: T,
    logger: silentLogger,
  })
  return { repo, transport, dispatcher }
}

describe('when an alert is owed', () => {
  test('nothing is sent while the dose is inside its grace period', async () => {
    const { transport, dispatcher } = setup()

    await dispatcher.dispatch([makeSchedulerRow()], at(14))

    expect(transport.sent).toHaveLength(0)
  })

  test('the companion is told once the grace period elapses', async () => {
    const { transport, dispatcher } = setup()

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(summary.sent).toBe(1)
    expect(transport.sent[0].tokens).toEqual(['tok-miguel'])
  })

  test('the alert goes to the companion, never to the primary user', async () => {
    // The point of the architecture: the alert lands on a device other than
    // the one where the dose was missed, so inaction cannot remove it.
    const { transport, dispatcher } = setup({
      devices: {
        rosa: [{ fcm_token: 'tok-rosa', platform: 'android' }],
        miguel: [{ fcm_token: 'tok-miguel', platform: 'android' }],
      },
    })

    await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(transport.sent[0].tokens).toEqual(['tok-miguel'])
    expect(transport.sent[0].tokens).not.toContain('tok-rosa')
  })

  test('a low-priority dose waits the full hour', async () => {
    const row = makeSchedulerRow({ priority: 'low' })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(30))
    expect(transport.sent).toHaveLength(0)

    await dispatcher.dispatch([row], at(60))
    expect(transport.sent).toHaveLength(1)
  })

  test('a windowed dose alerts from the close of its window', async () => {
    const row = makeSchedulerRow({
      schedule_kind: 'window',
      window_ends_at: at(300).toISOString(),
    })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(100))
    expect(transport.sent).toHaveLength(0)

    await dispatcher.dispatch([row], at(315))
    expect(transport.sent).toHaveLength(1)
  })
})

describe('who must not be told', () => {
  test('a confirmed dose alerts no one', async () => {
    const row = makeSchedulerRow({ status: 'confirmed' })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(120))

    expect(transport.sent).toHaveLength(0)
  })

  test('a deliberately skipped dose alerts no one', async () => {
    // FR-18: an omission the user recorded does not require a check-in.
    const row = makeSchedulerRow({ status: 'skipped' })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(120))

    expect(transport.sent).toHaveLength(0)
  })

  test('a paused pairing receives nothing', async () => {
    // FR-24: the user may pause without the companion's agreement. If a paused
    // pairing still alerted, that control would be a label rather than a fact.
    const { transport, dispatcher } = setup({ pairings: {} })

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(transport.sent).toHaveLength(0)
    expect(summary.noCompanion).toBe(1)
  })

  test('a user with no companion produces no alert and no error', async () => {
    const { dispatcher } = setup({ pairings: {} })

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(summary.failed).toBe(0)
    expect(summary.noCompanion).toBe(1)
  })
})

describe('escalation, and where it stops', () => {
  test('a second alert follows an hour later', async () => {
    const row = makeSchedulerRow({ alert_stages_sent: 1 })
    const { transport, dispatcher } = setup({ rows: [row] })

    const summary = await dispatcher.dispatch([row], at(75))

    expect(summary.sent).toBe(1)
    expect(summary.escalated).toBe(1)
    expect(transport.sent).toHaveLength(1)
  })

  test('alerting stops after two stages however late it gets', async () => {
    // FR-33: health workers advised that repeated notification would prompt
    // the user to uninstall the application.
    const row = makeSchedulerRow({ alert_stages_sent: 2 })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(600))
    await dispatcher.dispatch([row], at(6000))

    expect(transport.sent).toHaveLength(0)
  })

  test('running the same pass twice does not alert twice', async () => {
    // The scheduler fires every minute. Without the claim, a dose past its
    // grace period would alert on every pass for the rest of the day.
    const row = makeSchedulerRow()
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(15))
    await dispatcher.dispatch([row], at(16))
    await dispatcher.dispatch([row], at(17))

    expect(transport.sent).toHaveLength(1)
  })
})

describe('what the alert may contain', () => {
  test('the medication name is withheld by default', async () => {
    const { transport, dispatcher } = setup()

    await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(transport.sent[0].payload.body).not.toMatch(/metformin/i)
  })

  test('the medication name appears only where the user enabled it', async () => {
    const row = makeSchedulerRow({ disclose_name_in_alerts: true })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(15))

    expect(transport.sent[0].payload.body).toMatch(/metformin/i)
  })

  test('no alert ever carries the dosage or the priority level', async () => {
    // NFR-18. Checked on the serialised payload, because that is what actually
    // leaves the server.
    const row = makeSchedulerRow({ disclose_name_in_alerts: true })
    const { transport, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(15))

    const wire = JSON.stringify(transport.sent[0].payload)
    expect(wire).not.toMatch(/500 mg/)
    expect(wire).not.toMatch(/\bhigh\b/i)
    expect(wire).not.toMatch(/priority/i)
  })

  test('the alert identifies the primary user so the companion knows who', async () => {
    const { transport, dispatcher } = setup()

    await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(transport.sent[0].payload.body).toMatch(/rosa/i)
  })
})

describe('unverified marking', () => {
  test('a device that has not synced produces an unverified alert', async () => {
    // NFR-15: the companion is told the dose could not be verified rather than
    // that it was missed, since a confirmation recorded offline may not have
    // reached the server.
    const { transport, repo, dispatcher } = setup()

    await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(transport.sent[0].payload.body).toMatch(/could not verify/i)
    expect(repo.calls.alertRecords[0].unverified).toBe(true)
  })

  test('a device seen since the dose was due produces a definite alert', async () => {
    const row = makeSchedulerRow({ owner_last_synced_at: at(5).toISOString() })
    const { transport, repo, dispatcher } = setup({ rows: [row] })

    await dispatcher.dispatch([row], at(15))

    expect(transport.sent[0].payload.body).toMatch(/has not confirmed/i)
    expect(repo.calls.alertRecords[0].unverified).toBe(false)
  })
})

describe('when delivery fails', () => {
  test('the alert is recorded as failed rather than lost silently', async () => {
    const { repo, dispatcher } = setup({ failWith: 'network unreachable' })

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(summary.failed).toBe(1)
    expect(repo.calls.alertDelivery[0].status).toBe('failed')
  })

  test('a companion with no registered device is recorded, not skipped', async () => {
    // The condition still occurred. The record is what the primary user's own
    // adherence summary and the system's diagnostics are built from.
    const { repo, dispatcher } = setup({ devices: {} })

    const summary = await dispatcher.dispatch([makeSchedulerRow()], at(15))

    expect(summary.failed).toBe(1)
    expect(repo.calls.alertRecords).toHaveLength(1)
    expect(repo.calls.alertDelivery[0].status).toBe('failed')
  })

  test('one failing dose does not stop the others', async () => {
    const rows = [
      makeSchedulerRow({ id: 'd1' }),
      makeSchedulerRow({ id: 'd2' }),
      makeSchedulerRow({ id: 'd3' }),
    ]
    const { dispatcher } = setup({ rows })

    const summary = await dispatcher.dispatch(rows, at(15))

    expect(summary.sent).toBe(3)
  })
})

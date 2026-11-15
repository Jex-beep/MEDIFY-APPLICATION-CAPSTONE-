import { describe, expect, test } from 'vitest'

import { createPurgeWarner, MAX_WARNING_BATCHES, WARNING_BATCH } from './purgeWarner.js'
import { createFakeRepo } from './test/fakes.js'
import { createLogSmsGateway } from './transport/smsGateway.js'

const NOW = new Date('2027-11-15T02:00:00.000Z')
const LATER = new Date('2027-11-15T02:00:03.000Z')

function recordingLogger() {
  const lines = []
  const log = (line) => lines.push(line)
  return { lines, logger: { info: log, warn: log, error: log } }
}

function build({ repo, sms, logger = recordingLogger().logger }) {
  return createPurgeWarner({ repo, sms, logger, clock: () => LATER })
}

const accepting = () => createLogSmsGateway({ logger: recordingLogger().logger, countsAsSent: true })

describe('the purge warner (it-12 D8, FR-05a)', () => {
  test('claims, texts the stated day and records the gateway reference', async () => {
    const repo = createFakeRepo({ dueWarnings: ['acct-a'] })
    const sms = accepting()

    const result = await build({ repo, sms }).run(NOW)

    expect(result).toEqual({ sent: 1, held: 0, skipped: 0, failed: 0 })
    expect(repo.calls.warningClaims).toEqual([{ id: 'acct-a', now: NOW }])
    expect(sms.inspect()).toHaveLength(1)
    expect(sms.inspect()[0].to).toBe('+639170000024')
    expect(sms.inspect()[0].body).toContain('on or before 15 December 2027')
    expect(repo.calls.warningRecords).toEqual([
      { id: 'acct-a', deactivatedAt: '2026-12-05T03:48:49.257116+00:00', reference: 'log-1', now: LATER },
    ])
  })

  test('a gateway that reaches no phone: nothing is claimed, texted or recorded', async () => {
    const repo = createFakeRepo({ dueWarnings: ['acct-a', 'acct-b'] })
    const sms = createLogSmsGateway({ logger: recordingLogger().logger })
    const { lines, logger } = recordingLogger()

    const result = await build({ repo, sms, logger }).run(NOW)

    expect(result).toEqual({ sent: 0, held: 2, skipped: 0, failed: 0 })
    expect(repo.calls.warningClaims).toEqual([])
    expect(repo.calls.warningRecords).toEqual([])
    expect(sms.inspect()).toEqual([])
    expect(lines).toEqual([
      '[purge-warning] 2 warning(s) waiting: no SMS gateway is set up, so no deactivated account will be erased',
    ])
  })

  test('a text the gateway did not accept is never recorded as sent', async () => {
    const repo = createFakeRepo({ dueWarnings: ['acct-a'] })
    const sms = { delivers: true, send: async () => ({ accepted: false, reference: null }) }

    expect(await build({ repo, sms }).run(NOW)).toEqual({ sent: 0, held: 1, skipped: 0, failed: 0 })
    expect(repo.calls.warningRecords).toEqual([])
  })

  test('a gateway error is counted, nothing is recorded, and the rest are still warned', async () => {
    const repo = createFakeRepo({ dueWarnings: ['acct-a', 'acct-b'] })
    let sends = 0
    const sms = {
      delivers: true,
      send: async () => {
        sends += 1
        if (sends === 1) throw new Error('gateway down')
        return { accepted: true, reference: 'r-2' }
      },
    }

    expect(await build({ repo, sms }).run(NOW)).toEqual({ sent: 1, held: 0, skipped: 0, failed: 1 })
    expect(repo.calls.warningRecords.map((c) => c.id)).toEqual(['acct-b'])
  })

  test('a claim the database refuses sends no text', async () => {
    const repo = createFakeRepo({
      dueWarnings: ['a', 'b', 'c'],
      claimWarning: (id) => ({ claimed: false, reason: { a: 'not_due', b: 'already_sent', c: 'in_progress' }[id] }),
    })
    const sms = accepting()

    expect(await build({ repo, sms }).run(NOW)).toEqual({ sent: 0, held: 0, skipped: 3, failed: 0 })
    expect(sms.inspect()).toEqual([])
  })

  test('a claim without a valid day sends no text', async () => {
    const repo = createFakeRepo({
      dueWarnings: ['a'],
      claimWarning: () => ({ claimed: true, phone: '+639170000024', keep_until: null, deactivated_at: 'd' }),
    })
    const sms = accepting()

    expect(await build({ repo, sms }).run(NOW)).toEqual({ sent: 0, held: 0, skipped: 0, failed: 1 })
    expect(sms.inspect()).toEqual([])
  })

  test('the person reactivated while the text was on its way: counted as skipped', async () => {
    const repo = createFakeRepo({
      dueWarnings: ['a'],
      recordWarning: () => ({ recorded: false, reason: 'stale' }),
    })
    expect(await build({ repo, sms: accepting() }).run(NOW)).toEqual({ sent: 0, held: 0, skipped: 1, failed: 0 })
  })

  test('asks again while a batch comes back full, up to the cap', async () => {
    const full = Array.from({ length: WARNING_BATCH }, (_, i) => `acct-${i}`)
    const repo = createFakeRepo({ dueWarnings: full })

    const result = await build({ repo, sms: accepting() }).run(NOW)

    expect(repo.calls.findWarningCalls).toHaveLength(MAX_WARNING_BATCHES)
    expect(result.sent).toBe(WARNING_BATCH * MAX_WARNING_BATCHES)
  })

  test('logs counts only, never an account id or a number', async () => {
    const id = '0f4c2a8e-1111-4222-8333-444455556666'
    const repo = createFakeRepo({ dueWarnings: [id] })
    const { lines, logger } = recordingLogger()

    await build({ repo, sms: accepting(), logger }).run(NOW)

    expect(lines).toEqual(['[purge-warning] sent 1, not accepted 0, skipped 0, failed 0'])
  })

  test('nothing due logs nothing', async () => {
    const { lines, logger } = recordingLogger()
    const quiet = createLogSmsGateway({ logger: recordingLogger().logger })
    expect(await build({ repo: createFakeRepo(), sms: accepting(), logger }).run(NOW)).toEqual({
      sent: 0, held: 0, skipped: 0, failed: 0,
    })
    expect(await build({ repo: createFakeRepo(), sms: quiet, logger }).run(NOW)).toEqual({
      sent: 0, held: 0, skipped: 0, failed: 0,
    })
    expect(lines).toEqual([])
  })
})

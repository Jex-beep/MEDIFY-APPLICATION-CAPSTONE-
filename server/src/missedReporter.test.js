import { describe, expect, test, vi } from 'vitest'

import { REPORT_BATCH, createMissedReporter } from './missedReporter.js'
import { silentLogger } from './test/fakes.js'

const NOW = new Date('2026-09-21T00:00:00.000Z')

function compiled(count, week = '2026-09-14') {
  return { compiled: true, report_id: 'r', week_start: week, week_end: '2026-09-20', missed_count: count }
}

function build({ due = ['rosa'], compile = async () => compiled(3), devices = { rosa: [{ fcm_token: 't1' }] }, send } = {}) {
  const repo = {
    findDueMissedReports: vi.fn(async () => due),
    compileMissedReport: vi.fn(compile),
    findDeviceTokens: vi.fn(async (id) => devices[id] ?? []),
  }
  const transport = { send: vi.fn(send ?? (async () => ({ delivered: 1, failed: 0 }))) }
  const logger = { ...silentLogger, info: vi.fn(), error: vi.fn() }
  return { reporter: createMissedReporter({ repo, transport, logger }), repo, transport, logger }
}

describe('the weekly missed-dose report (it-14 D5, D6)', () => {
  test('compiles each due account and pushes the report to its devices', async () => {
    const { reporter, repo, transport } = build()

    const summary = await reporter.run(NOW)

    expect(repo.findDueMissedReports).toHaveBeenCalledWith(NOW, REPORT_BATCH)
    expect(repo.compileMissedReport).toHaveBeenCalledWith('rosa', NOW)
    expect(transport.send).toHaveBeenCalledWith({
      tokens: ['t1'],
      payload: {
        title: 'Your weekly missed-dose report is ready',
        body: "3 doses weren't confirmed in time last week. Tap to see which ones.",
        data: { kind: 'missed_report', weekStart: '2026-09-14' },
      },
    })
    expect(summary).toMatchObject({ considered: 1, compiled: 1, notified: 1, failed: 0 })
  })

  test('a week with nothing missed is compiled but nothing is pushed (C94)', async () => {
    const { reporter, transport, repo } = build({ compile: async () => compiled(0) })
    const summary = await reporter.run(NOW)
    expect(transport.send).not.toHaveBeenCalled()
    expect(repo.findDeviceTokens).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ compiled: 1, empty: 1, notified: 0 })
  })

  test('no device: the in-app card is the delivery, not a failure', async () => {
    const { reporter, transport } = build({ devices: {} })
    const summary = await reporter.run(NOW)
    expect(transport.send).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ compiled: 1, inAppOnly: 1, failed: 0, pushFailed: 0 })
  })

  test('a week with a dose still undecided waits; other refusals are skipped', async () => {
    const answers = { a: { compiled: false, reason: 'still_open' }, b: { compiled: false, reason: 'already_compiled' } }
    const { reporter, transport } = build({ due: ['a', 'b'], compile: async (id) => answers[id] })
    const summary = await reporter.run(NOW)
    expect(transport.send).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ considered: 2, compiled: 0, waiting: 1, skipped: 1 })
  })

  test('one failure never stops the others', async () => {
    const compile = async (id) => {
      if (id === 'a') throw new Error('db hiccup')
      return compiled(2)
    }
    const { reporter, transport } = build({ due: ['a', 'rosa'], compile })
    const summary = await reporter.run(NOW)
    expect(transport.send).toHaveBeenCalledOnce()
    expect(summary).toMatchObject({ considered: 2, failed: 1, compiled: 1, notified: 1 })
  })

  test('a push that fails is counted and not retried: the report stays compiled', async () => {
    const { reporter, transport, repo } = build({ send: async () => { throw new Error('fcm down') } })
    const summary = await reporter.run(NOW)
    expect(transport.send).toHaveBeenCalledOnce()
    expect(repo.compileMissedReport).toHaveBeenCalledOnce()
    expect(summary).toMatchObject({ compiled: 1, pushFailed: 1, notified: 0 })
  })

  test('a device lookup that fails counts as a failed push', async () => {
    const { reporter, repo } = build()
    repo.findDeviceTokens.mockRejectedValueOnce(new Error('down'))
    expect(await reporter.run(NOW)).toMatchObject({ compiled: 1, pushFailed: 1 })
  })

  test('a malformed compile answer is never pushed half-built', async () => {
    const { reporter, transport } = build({ compile: async () => ({ compiled: true, missed_count: 2 }) })
    const summary = await reporter.run(NOW)
    expect(transport.send).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ compiled: 1, pushFailed: 1 })
  })

  test('the list failing is one failure, nothing else happens', async () => {
    const { reporter, repo } = build()
    repo.findDueMissedReports.mockRejectedValueOnce(new Error('down'))
    expect(await reporter.run(NOW)).toMatchObject({ considered: 0, failed: 1 })
    expect(repo.compileMissedReport).not.toHaveBeenCalled()
  })

  test('logs counts only, never an account id', async () => {
    const { reporter, logger } = build({ due: ['acct-secret-id'], devices: {} })
    await reporter.run(NOW)
    const lines = [...logger.info.mock.calls, ...logger.error.mock.calls].flat().join('\n')
    expect(lines).toContain('1 compiled')
    expect(lines).not.toContain('acct-secret-id')
  })
})

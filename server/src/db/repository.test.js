import { describe, expect, test, vi } from 'vitest'

const calls = []

function query(table) {
  const chain = {}
  for (const method of ['update', 'in', 'eq', 'is', 'select', 'insert']) {
    chain[method] = (...args) => {
      calls.push([table, method, ...args])
      return chain
    }
  }
  chain.then = (resolve) => resolve({ data: [], error: null })
  return chain
}

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    from: (table) => query(table),
    rpc: async (fn, args) => {
      calls.push(['rpc', fn, args])
      return { data: 4, error: null }
    },
  }),
}))

const { createRepository } = await import('./repository.js')

describe('repository writes', () => {
  test('markMissed only marks pending doses that were never withdrawn', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })

    await repo.markMissed(['dose-1'])

    expect(calls).toContainEqual(['dose_events', 'update', { status: 'missed' }])
    expect(calls).toContainEqual(['dose_events', 'eq', 'status', 'pending'])
    expect(calls).toContainEqual(['dose_events', 'is', 'withdrawn_at', null])
  })

  test('claimPrompt asks claim_due_prompt, and anything but claimed: true is not a claim (it-13 D3)', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })

    const claimed = await repo.claimPrompt({ id: 'dose-1' }, new Date('2026-11-20T00:00:00.000Z'))

    expect(calls).toEqual([
      ['rpc', 'claim_due_prompt', { p_dose_event_id: 'dose-1', p_now: '2026-11-20T00:00:00.000Z' }],
    ])
    expect(claimed).toBe(false)
  })

  test('topUpDoseEvents calls the service-role top-up', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })

    expect(await repo.topUpDoseEvents()).toBe(4)
    expect(calls).toContainEqual(['rpc', 'top_up_all_dose_events', undefined])
  })

  test('issueCompanionAlert passes the dose, stage, flag and pass time to the RPC', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
    const now = new Date('2026-09-14T08:15:00.000Z')

    await repo.issueCompanionAlert({ doseId: 'dose-1', stage: 2, unverified: true }, now)

    expect(calls).toContainEqual(['rpc', 'issue_companion_alert', {
      p_dose_event_id: 'dose-1', p_stage: 2, p_unverified: true, p_now: '2026-09-14T08:15:00.000Z',
    }])
  })
})

describe('the account purge RPCs (it-7 D7)', () => {
  test('findDuePurges passes the run time and the batch size', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
    const now = new Date('2026-12-15T02:00:00.000Z')

    expect(await repo.findDuePurges(now, 25)).toEqual([])
    expect(calls).toContainEqual(['rpc', 'find_due_account_purges', { p_now: '2026-12-15T02:00:00.000Z', p_limit: 25 }])
  })

  test('purgeAccount passes the account and the run time', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
    const now = new Date('2026-12-15T02:00:00.000Z')

    await repo.purgeAccount('acct-1', now)
    expect(calls).toContainEqual(['rpc', 'purge_account', { p_account: 'acct-1', p_now: '2026-12-15T02:00:00.000Z' }])
  })
})

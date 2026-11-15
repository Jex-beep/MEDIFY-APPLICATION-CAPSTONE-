import { describe, expect, test, vi } from 'vitest'

const calls = []
let answer = { data: [], error: null }

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async (fn, args) => {
      calls.push([fn, args])
      return answer
    },
  }),
}))

const { createRetentionRepository } = await import('./retentionRepository.js')

const NOW = new Date('2027-11-15T02:00:00.000Z')

function repoWith(next) {
  calls.length = 0
  answer = next
  return createRetentionRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
}

describe('the retention RPCs (it-12 D4-D6)', () => {
  test('findDuePurgeWarnings passes the run time and the batch size', async () => {
    const repo = repoWith({ data: ['a'], error: null })
    expect(await repo.findDuePurgeWarnings(NOW, 25)).toEqual(['a'])
    expect(calls).toEqual([['find_due_purge_warnings', { p_now: '2027-11-15T02:00:00.000Z', p_limit: 25 }]])
  })

  test('a list that is not an array is treated as empty', async () => {
    const repo = repoWith({ data: null, error: null })
    expect(await repo.findDuePurgeWarnings(NOW)).toEqual([])
    expect(await repo.findDueDeactivatedPurges(NOW)).toEqual([])
  })

  test('claimPurgeWarning passes the account and returns the answer', async () => {
    const claim = { claimed: true, phone: '+639170000024', keep_until: '2027-12-15', deactivated_at: 'd' }
    const repo = repoWith({ data: claim, error: null })
    expect(await repo.claimPurgeWarning('acct-1', NOW)).toEqual(claim)
    expect(calls).toEqual([['claim_purge_warning', { p_account: 'acct-1', p_now: '2027-11-15T02:00:00.000Z' }]])
  })

  test('recordPurgeWarningSent names the deactivation exactly as the claim gave it', async () => {
    const repo = repoWith({ data: { recorded: true }, error: null })
    await repo.recordPurgeWarningSent('acct-1', '2026-12-05T03:48:49.257116+00:00', 'ref-1', NOW)
    expect(calls).toEqual([
      [
        'record_purge_warning_sent',
        {
          p_account: 'acct-1',
          p_deactivated_at: '2026-12-05T03:48:49.257116+00:00',
          p_gateway_ref: 'ref-1',
          p_now: '2027-11-15T02:00:00.000Z',
        },
      ],
    ])
  })

  test('the purge calls pass the run time', async () => {
    const repo = repoWith({ data: { purged: true, notified: 1 }, error: null })
    expect(await repo.purgeDeactivatedAccount('acct-1', NOW)).toEqual({ purged: true, notified: 1 })
    await repo.findDueDeactivatedPurges(NOW, 25)
    expect(calls).toEqual([
      ['purge_deactivated_account', { p_account: 'acct-1', p_now: '2027-11-15T02:00:00.000Z' }],
      ['find_due_deactivated_purges', { p_now: '2027-11-15T02:00:00.000Z', p_limit: 25 }],
    ])
  })

  test('a database error is thrown, never swallowed', async () => {
    const repo = repoWith({ data: null, error: new Error('permission denied') })
    await expect(repo.purgeDeactivatedAccount('acct-1', NOW)).rejects.toThrow('permission denied')
    await expect(repo.claimPurgeWarning('acct-1', NOW)).rejects.toThrow('permission denied')
  })
})

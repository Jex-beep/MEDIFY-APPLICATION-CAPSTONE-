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

const { createReportRepository } = await import('./reportRepository.js')

const NOW = new Date('2026-09-21T00:00:00.000Z')

function repoWith(next) {
  calls.length = 0
  answer = next
  return createReportRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
}

describe('the weekly report RPCs (it-14 D2, D3)', () => {
  test('findDueMissedReports passes the run time and the batch size', async () => {
    const repo = repoWith({ data: ['a', 'b'], error: null })
    expect(await repo.findDueMissedReports(NOW, 100)).toEqual(['a', 'b'])
    expect(calls).toEqual([['find_due_missed_reports', { p_now: '2026-09-21T00:00:00.000Z', p_limit: 100 }]])
  })

  test('a list that is not an array is treated as empty', async () => {
    const repo = repoWith({ data: null, error: null })
    expect(await repo.findDueMissedReports(NOW)).toEqual([])
  })

  test('compileMissedReport passes the account and returns the answer', async () => {
    const result = { compiled: true, report_id: 'r', week_start: '2026-09-14', week_end: '2026-09-20', missed_count: 3 }
    const repo = repoWith({ data: result, error: null })
    expect(await repo.compileMissedReport('acct-1', NOW)).toEqual(result)
    expect(calls).toEqual([['compile_missed_report', { p_owner: 'acct-1', p_now: '2026-09-21T00:00:00.000Z' }]])
  })

  test('a database error is thrown, never read as an answer', async () => {
    const repo = repoWith({ data: null, error: new Error('permission denied') })
    await expect(repo.compileMissedReport('acct-1', NOW)).rejects.toThrow('permission denied')
    await expect(repo.findDueMissedReports(NOW)).rejects.toThrow('permission denied')
  })
})

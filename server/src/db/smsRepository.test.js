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

const { createSmsRepository } = await import('./smsRepository.js')

const NOW = new Date('2026-11-20T02:00:00.000Z')

function repoWith(next) {
  calls.length = 0
  answer = next
  return createSmsRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
}

describe('the text message RPCs (it-13 D4, D6)', () => {
  test('claimSmsBatch passes the run time and the batch size', async () => {
    const repo = repoWith({ data: [{ id: 'a' }], error: null })
    expect(await repo.claimSmsBatch(NOW, 50)).toEqual([{ id: 'a' }])
    expect(calls).toEqual([['claim_sms_batch', { p_now: '2026-11-20T02:00:00.000Z', p_limit: 50 }]])
  })

  test('a batch that is not a list is treated as empty', async () => {
    const repo = repoWith({ data: null, error: null })
    expect(await repo.claimSmsBatch(NOW)).toEqual([])
  })

  test('recordSmsResult passes every field of the answer', async () => {
    const repo = repoWith({ data: { recorded: true, status: 'accepted' }, error: null })
    const result = await repo.recordSmsResult(
      { id: 's1', attempt: 2, outcome: 'accepted', gateway: 'log', reference: 'ref' },
      NOW,
    )
    expect(result).toEqual({ recorded: true, status: 'accepted' })
    expect(calls).toEqual([
      ['record_sms_result', {
        p_id: 's1', p_attempt: 2, p_outcome: 'accepted', p_gateway: 'log', p_reference: 'ref',
        p_error: null, p_now: '2026-11-20T02:00:00.000Z',
      }],
    ])
  })

  test('a database error is thrown, never read as an empty batch', async () => {
    const repo = repoWith({ data: null, error: new Error('down') })
    await expect(repo.claimSmsBatch(NOW)).rejects.toThrow('down')
    await expect(repo.recordSmsResult({ id: 's', attempt: 1, outcome: 'error', gateway: 'log' }, NOW))
      .rejects.toThrow('down')
  })
})

describe('the text-message record clean-up RPC (it-16 D4)', () => {
  test('purgeOldSmsMessages passes the run time and the batch size and returns the count', async () => {
    const repo = repoWith({ data: 7, error: null })
    expect(await repo.purgeOldSmsMessages(NOW, 1000)).toBe(7)
    expect(calls).toEqual([['purge_old_sms_messages', { p_now: '2026-11-20T02:00:00.000Z', p_limit: 1000 }]])
  })

  test('a database error is thrown', async () => {
    const repo = repoWith({ data: null, error: new Error('down') })
    await expect(repo.purgeOldSmsMessages(NOW, 10)).rejects.toThrow('down')
  })
})

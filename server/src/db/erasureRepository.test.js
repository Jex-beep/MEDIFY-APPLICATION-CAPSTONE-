import { describe, expect, test, vi } from 'vitest'

const calls = []
let answer = { data: null, error: null }

vi.mock('@supabase/supabase-js', () => ({
  createClient: () => ({
    rpc: async (fn, args) => {
      calls.push([fn, args])
      return answer
    },
  }),
}))

const { createErasureRepository } = await import('./erasureRepository.js')

function repoWith(next) {
  calls.length = 0
  answer = next
  return createErasureRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
}

describe('the erasure RPCs (it-15 D3)', () => {
  test('findAccountForErasure passes the number as given', async () => {
    const repo = repoWith({ data: { found: false }, error: null })
    expect(await repo.findAccountForErasure('09170000001')).toEqual({ found: false })
    expect(calls).toEqual([['find_account_for_erasure', { p_phone: '09170000001' }]])
  })

  test('eraseAccountOnRequest passes the account, number and operator', async () => {
    const repo = repoWith({ data: { erased: true, notified: 0 }, error: null })
    const result = await repo.eraseAccountOnRequest({ accountId: 'a', phone: '0917', operator: 'J. Cruz' })
    expect(result).toEqual({ erased: true, notified: 0 })
    expect(calls).toEqual([
      ['erase_account_on_request', { p_account: 'a', p_phone: '0917', p_operator: 'J. Cruz' }],
    ])
  })

  test('a database error is thrown, never read as an answer', async () => {
    const repo = repoWith({ data: null, error: new Error('permission denied') })
    await expect(repo.findAccountForErasure('0917')).rejects.toThrow('permission denied')
    await expect(
      repo.eraseAccountOnRequest({ accountId: 'a', phone: '0917', operator: 'J' }),
    ).rejects.toThrow('permission denied')
  })
})

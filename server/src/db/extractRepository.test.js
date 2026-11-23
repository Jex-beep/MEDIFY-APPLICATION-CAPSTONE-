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

const { createExtractRepository } = await import('./extractRepository.js')

function repoWith(next) {
  calls.length = 0
  answer = next
  return createExtractRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })
}

const ENTRIES = [{ phone: '09170000001', code: 'P01' }]

describe('the study extract RPC (it-16 D5, D6)', () => {
  test('passes the codes list unchanged and returns { unmatched, rows }', async () => {
    const repo = repoWith({ data: { unmatched: ['P02'], rows: [{ respondent_code: 'P01' }] }, error: null })
    expect(await repo.studyExtract(ENTRIES)).toEqual({ unmatched: ['P02'], rows: [{ respondent_code: 'P01' }] })
    expect(calls).toEqual([['study_extract', { p_codes: ENTRIES }]])
  })

  test('a database error is thrown, never read as an answer', async () => {
    const repo = repoWith({ data: null, error: Object.assign(new Error('bad'), { code: 'MDV01' }) })
    await expect(repo.studyExtract(ENTRIES)).rejects.toMatchObject({ code: 'MDV01' })
  })

  test('an answer of the wrong shape is refused', async () => {
    for (const data of [null, [], { rows: [] }, { unmatched: [], rows: {} }]) {
      const repo = repoWith({ data, error: null })
      await expect(repo.studyExtract(ENTRIES)).rejects.toThrow('unexpected answer')
    }
  })
})

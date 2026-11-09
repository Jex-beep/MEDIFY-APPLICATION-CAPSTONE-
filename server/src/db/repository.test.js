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
    rpc: async (fn) => {
      calls.push(['rpc', fn])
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

  test('topUpDoseEvents calls the service-role top-up', async () => {
    calls.length = 0
    const repo = createRepository({ supabaseUrl: 'http://x', serviceRoleKey: 'k' })

    expect(await repo.topUpDoseEvents()).toBe(4)
    expect(calls).toContainEqual(['rpc', 'top_up_all_dose_events'])
  })
})

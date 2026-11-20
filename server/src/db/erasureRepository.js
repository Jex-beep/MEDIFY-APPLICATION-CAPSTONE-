import { createClient } from '@supabase/supabase-js'

/**
 * The database calls for erasing a participant's account at once on their request
 * (it-15 D3; paper pp. 121, 123). Every rule (the number must match, a named operator,
 * no administrator, the lock order) is enforced in the database functions; these only
 * pass the arguments through and return the answer.
 */
export function createErasureRepository(env) {
  const client = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  async function call(fn, args) {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw error
    return data
  }

  return {
    /** { found: false } or { found: true, account_id, display_name, phone_masked, state, is_admin, live_pairings }. */
    async findAccountForErasure(phone) {
      return call('find_account_for_erasure', { p_phone: phone })
    },

    /** { erased: true, notified } or { erased: false, reason }. */
    async eraseAccountOnRequest({ accountId, phone, operator }) {
      return call('erase_account_on_request', {
        p_account: accountId,
        p_phone: phone,
        p_operator: operator,
      })
    },
  }
}

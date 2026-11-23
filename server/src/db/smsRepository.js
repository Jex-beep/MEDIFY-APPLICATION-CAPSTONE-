import { createClient } from '@supabase/supabase-js'

/**
 * The database calls for text messages (it-13 D4, D6). Every decision is made in the database
 * functions: which texts may still go, to which number, and what the gateway's answer means.
 * These only pass the run time (clamped by the database) and return the answer.
 */
export function createSmsRepository(env) {
  const client = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  async function call(fn, args) {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw error
    return data
  }

  return {
    /**
     * Takes up to `limit` texts to hand over, oldest first, after cancelling those that must no
     * longer go. Each: { id, kind, attempt, phone, notice_kind, payload, timezone }.
     */
    async claimSmsBatch(now, limit = 50) {
      const data = await call('claim_sms_batch', { p_now: now.toISOString(), p_limit: limit })
      return Array.isArray(data) ? data : []
    },

    /**
     * Records the gateway's answer for one attempt: 'accepted', 'not_accepted' or 'error'.
     * Returns { recorded: true, status } or { recorded: false, reason: 'gone' | 'stale' }.
     */
    async recordSmsResult({ id, attempt, outcome, gateway, reference = null, error = null }, now) {
      return call('record_sms_result', {
        p_id: id,
        p_attempt: attempt,
        p_outcome: outcome,
        p_gateway: gateway,
        p_reference: reference,
        p_error: error,
        p_now: now.toISOString(),
      })
    },

    /**
     * Deletes up to `limit` finished texts older than system_timing.sms_ledger_days (it-16 D4).
     * Returns how many were deleted.
     */
    async purgeOldSmsMessages(now, limit) {
      return call('purge_old_sms_messages', { p_now: now.toISOString(), p_limit: limit })
    },
  }
}

import { createClient } from '@supabase/supabase-js'

/**
 * The database calls for FR-05a: warning and purging accounts that stayed deactivated.
 *
 * Kept apart from repository.js so the whole of what can erase a deactivated account is in one
 * short file. Every decision is made in the database functions; these only pass the run time
 * (which the database clamps, so nothing is warned or purged early) and return the answer.
 */
export function createRetentionRepository(env) {
  const client = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  async function call(fn, args) {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw error
    return data
  }

  return {
    /** Deactivated accounts whose 30-day warning is due and not yet accepted, oldest first. */
    async findDuePurgeWarnings(now, limit = 25) {
      const data = await call('find_due_purge_warnings', { p_now: now.toISOString(), p_limit: limit })
      return Array.isArray(data) ? data : []
    },

    /**
     * Takes one warning for sending. Returns { claimed: false, reason } or
     * { claimed: true, phone, keep_until: 'YYYY-MM-DD', deactivated_at }.
     */
    async claimPurgeWarning(accountId, now) {
      return call('claim_purge_warning', { p_account: accountId, p_now: now.toISOString() })
    },

    /**
     * Records that the gateway accepted the warning for that deactivation. Returns
     * { recorded: true } or { recorded: false, reason: 'gone' | 'stale' | 'not_claimed' }.
     */
    async recordPurgeWarningSent(accountId, deactivatedAt, gatewayRef, now) {
      return call('record_purge_warning_sent', {
        p_account: accountId,
        p_deactivated_at: deactivatedAt,
        p_gateway_ref: gatewayRef,
        p_now: now.toISOString(),
      })
    },

    /** Accounts deactivated for a year whose accepted warning is at least 30 days old. */
    async findDueDeactivatedPurges(now, limit = 25) {
      const data = await call('find_due_deactivated_purges', { p_now: now.toISOString(), p_limit: limit })
      return Array.isArray(data) ? data : []
    },

    /**
     * Erases one such account in its own transaction, re-checking everything under a lock.
     * Returns { purged: true, notified } or { purged: false, reason: 'gone' | 'not_due' | 'admin' }.
     */
    async purgeDeactivatedAccount(accountId, now) {
      return call('purge_deactivated_account', { p_account: accountId, p_now: now.toISOString() })
    },
  }
}

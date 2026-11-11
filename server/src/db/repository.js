import { createClient } from '@supabase/supabase-js'

/**
 * Every database read and write the scheduler performs.
 *
 * Isolated behind one object so the dispatchers can be exercised against a
 * fake, and so there is a single place to look when asking what this process
 * touches. It connects with the service role, which bypasses row-level
 * security — necessary because grace evaluation spans every account, and the
 * reason that key never leaves this container.
 */
export function createRepository(env) {
  const client = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    /** The single row of timing constants (NFR-31). */
    async readTimingRow() {
      const { data, error } = await client
        .from('system_timing')
        .select('*')
        .maybeSingle()
      if (error) throw error
      return data
    },

    /**
     * Unresolved doses whose scheduled moment has arrived. The upper bound
     * keeps a long-dormant server from alerting on a week of stale doses the
     * moment it comes back up.
     */
    async findDueDoses(now, lookbackHours = 24) {
      const since = new Date(now.getTime() - lookbackHours * 3_600_000)
      const { data, error } = await client
        .from('v_scheduler_doses')
        .select('*')
        .lte('scheduled_for', now.toISOString())
        .gte('scheduled_for', since.toISOString())
        .order('scheduled_for', { ascending: true })
      if (error) throw error
      return data ?? []
    },

    /** Push tokens registered to an account. */
    async findDeviceTokens(accountId) {
      const { data, error } = await client
        .from('devices')
        .select('fcm_token, platform')
        .eq('account_id', accountId)
      if (error) throw error
      return data ?? []
    },

    /**
     * Claims the right to send a prompt for this dose.
     *
     * Returns false when a row already exists, which is how the minute-cron
     * avoids prompting twice. The record is written *before* the send, so a
     * crash mid-dispatch can only ever lose a notification, never duplicate it.
     */
    async claimPrompt(dose, now) {
      const { error } = await client.from('notification_dispatches').insert({
        kind: 'due_dose',
        account_id: dose.owner_id,
        dose_event_id: dose.id,
        reference_time: dose.scheduled_for,
        dispatched_at: now.toISOString(),
      })
      if (error) {
        if (isUniqueViolation(error)) return false
        throw error
      }
      return true
    },

    /**
     * Asks the database to issue one alert stage (D7). It locks the dose, re-checks it, picks
     * the active companion and writes the alert with its in-app notice in one transaction.
     * Returns { issued, reason } or { issued: true, alert_id, notice_id, companion_id, payload }.
     */
    async issueCompanionAlert({ doseId, stage, unverified }, now) {
      const { data, error } = await client.rpc('issue_companion_alert', {
        p_dose_event_id: doseId,
        p_stage: stage,
        p_unverified: unverified,
        p_now: now.toISOString(),
      })
      if (error) throw error
      return data
    },

    async markPromptDelivery(doseEventId, status) {
      const { error } = await client
        .from('notification_dispatches')
        .update({ delivery_status: status })
        .eq('dose_event_id', doseEventId)
        .eq('kind', 'due_dose')
      if (error) throw error
    },

    /**
     * Active, counted medications of active accounts whose supply is at or below the
     * threshold and not yet warned about (FR-37). A pre-filter only: the claim re-checks.
     */
    async findLowStockMedications() {
      const { data, error } = await client
        .from('v_inventory_status')
        .select('*')
        .eq('is_low_stock', true)
        .is('low_stock_notified_at', null)
      if (error) throw error
      return data ?? []
    },

    /**
     * Asks the database to claim one refill warning (it-5 D5). It locks the medicine and
     * its supply, re-checks low / unwarned / active / quiet hours, and stamps the claim in
     * one transaction, so a refill that lands first is never stamped as warned (C29).
     * Returns { claimed: false, reason } or { claimed: true, owner_id, payload }.
     */
    async claimLowStockWarning(medicationId, now) {
      const { data, error } = await client.rpc('claim_low_stock_warning', {
        p_medication_id: medicationId,
        p_now: now.toISOString(),
      })
      if (error) throw error
      return data
    },

    /**
     * Records that a dose was not confirmed in time.
     *
     * This changes no alerting behaviour — it has already happened by now — but
     * it lets the day's list say "not confirmed in time" rather than leaving a
     * long-past dose looking merely pending. A missed dose can still be
     * confirmed late; confirm_dose() refuses only a deliberate skip.
     */
    /**
     * Extends every active account's doses to the scheduling horizon (C7).
     * Insert-only, so existing dose ids never change. Returns rows inserted.
     */
    async topUpDoseEvents() {
      const { data, error } = await client.rpc('top_up_all_dose_events')
      if (error) throw error
      return data ?? 0
    },

    /**
     * Accounts whose 30-day deletion period has passed (it-7 D7), oldest first. The function
     * clamps a future time to now(), so an account is never purged early.
     */
    async findDuePurges(now, limit = 25) {
      const { data, error } = await client.rpc('find_due_account_purges', {
        p_now: now.toISOString(),
        p_limit: limit,
      })
      if (error) throw error
      return Array.isArray(data) ? data : []
    },

    /**
     * Erases one account (FR-05) in its own transaction: re-checks it is due, tells everyone it
     * was paired with (FR-06), then deletes the auth user so everything goes by cascade.
     * Returns { purged: true, notified } or { purged: false, reason: 'gone' | 'not_due' }.
     */
    async purgeAccount(accountId, now) {
      const { data, error } = await client.rpc('purge_account', {
        p_account: accountId,
        p_now: now.toISOString(),
      })
      if (error) throw error
      return data
    },

    async markMissed(doseIds) {
      if (doseIds.length === 0) return 0
      const { error } = await client
        .from('dose_events')
        .update({ status: 'missed' })
        .in('id', doseIds)
        .eq('status', 'pending')
        // Backstop: a withdrawn dose (Undo) never becomes missed. v_scheduler_doses already
        // excludes it, but the write must not depend on the read being current.
        .is('withdrawn_at', null)
      if (error) throw error
      return doseIds.length
    },
  }
}

/** Postgres 23505, however the client surfaces it. */
function isUniqueViolation(error) {
  return error?.code === '23505' || /duplicate key/i.test(error?.message ?? '')
}

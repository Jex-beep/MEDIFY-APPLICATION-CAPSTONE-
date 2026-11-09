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
     * The live pairing for a primary user, if any.
     *
     * Only an accepted, unpaused pairing receives alerts: pausing must actually
     * suppress them, or FR-24 would be a label rather than a behaviour.
     */
    async findActivePairing(primaryUserId) {
      const { data, error } = await client
        .from('pairings')
        .select('id, companion_id')
        .eq('primary_user_id', primaryUserId)
        .eq('status', 'active')
        .not('companion_id', 'is', null)
        .maybeSingle()
      if (error) throw error
      return data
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

    /** Claims one alert stage. Returns false if that stage was already sent. */
    async claimAlertStage({ dose, pairingId, stage, unverified, disclosedName }, now) {
      const { data, error } = await client
        .from('alerts')
        .insert({
          dose_event_id: dose.id,
          pairing_id: pairingId,
          primary_user_id: dose.owner_id,
          stage,
          dispatched_at: now.toISOString(),
          was_unverified: unverified,
          disclosed_medication_name: disclosedName,
        })
        .select('id')
        .single()

      if (error) {
        if (isUniqueViolation(error)) return null
        throw error
      }
      return data.id
    },

    async markAlertDelivery(alertId, status) {
      const { error } = await client
        .from('alerts')
        .update({ delivery_status: status })
        .eq('id', alertId)
      if (error) throw error
    },

    async markPromptDelivery(doseEventId, status) {
      const { error } = await client
        .from('notification_dispatches')
        .update({ delivery_status: status })
        .eq('dose_event_id', doseEventId)
        .eq('kind', 'due_dose')
      if (error) throw error
    },

    /** Active medications whose supply has fallen below its threshold (FR-37). */
    async findLowStockMedications() {
      const { data, error } = await client
        .from('v_inventory_status')
        .select('*')
        .eq('is_low_stock', true)
      if (error) throw error
      return data ?? []
    },

    /**
     * Claims the right to warn about one medication's supply.
     *
     * The conditional update is the claim: only the caller that flips a null
     * timestamp gets a row back, so two overlapping passes cannot both warn.
     * record_refill() sets it back to null, which is what allows a second
     * warning after the supply has run down again.
     */
    async claimLowStockWarning(medicationId, now) {
      const { data, error } = await client
        .from('inventory')
        .update({ low_stock_notified_at: now.toISOString() })
        .eq('medication_id', medicationId)
        .is('low_stock_notified_at', null)
        .select('medication_id')
      if (error) throw error
      return (data ?? []).length > 0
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

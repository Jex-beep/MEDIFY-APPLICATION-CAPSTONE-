/**
 * Fakes for the scheduler's collaborators.
 *
 * The repository fake keeps the same uniqueness guarantees as the real one —
 * a prompt claimed twice returns false, an alert stage claimed twice returns
 * null — because those constraints are the mechanism that stops the minute
 * cron from notifying people repeatedly. A fake that let duplicates through
 * would let the very bug it is meant to catch pass.
 */

export function createFakeRepo({
  doses = [],
  pairings = {},
  devices = {},
  timingRow = null,
} = {}) {
  const claimedPrompts = new Set()
  const claimedAlerts = new Set()
  const alertRecords = []
  const promptDelivery = []
  const alertDelivery = []
  const missed = []
  const topUps = []
  let alertSeq = 0

  return {
    calls: { alertRecords, promptDelivery, alertDelivery, missed, topUps },

    async readTimingRow() {
      return timingRow
    },

    async findDueDoses() {
      return doses
    },

    async findDeviceTokens(accountId) {
      return devices[accountId] ?? []
    },

    async findActivePairing(primaryUserId) {
      return pairings[primaryUserId] ?? null
    },

    async claimPrompt(dose) {
      if (claimedPrompts.has(dose.id)) return false
      claimedPrompts.add(dose.id)
      return true
    },

    async claimAlertStage({ dose, pairingId, stage, unverified, disclosedName }) {
      const key = `${dose.id}:${stage}`
      if (claimedAlerts.has(key)) return null
      claimedAlerts.add(key)
      const id = `alert-${++alertSeq}`
      alertRecords.push({ id, doseId: dose.id, pairingId, stage, unverified, disclosedName })
      return id
    },

    async markAlertDelivery(alertId, status) {
      alertDelivery.push({ alertId, status })
    },

    async markPromptDelivery(doseEventId, status) {
      promptDelivery.push({ doseEventId, status })
    },

    async topUpDoseEvents() {
      topUps.push(true)
      return 0
    },

    async markMissed(ids) {
      missed.push(...ids)
      return ids.length
    },
  }
}

/** Captures sends instead of performing them. */
export function createFakeTransport({ failWith = null } = {}) {
  const sent = []
  return {
    name: 'fake',
    sent,
    async send(message) {
      if (failWith) throw new Error(failWith)
      sent.push(message)
      return { delivered: message.tokens.length, failed: 0 }
    },
  }
}

export const silentLogger = {
  info: () => {},
  warn: () => {},
  error: () => {},
}

/** A row shaped like v_scheduler_doses. */
export function makeSchedulerRow(overrides = {}) {
  const scheduledFor = overrides.scheduled_for ?? '2026-09-14T08:00:00.000Z'
  return {
    id: 'dose-1',
    owner_id: 'rosa',
    medication_id: 'med-1',
    scheduled_for: scheduledFor,
    window_ends_at: null,
    schedule_kind: 'clock',
    status: 'pending',
    medication_name: 'Metformin',
    priority: 'high',
    disclose_name_in_alerts: false,
    grace_starts_at: scheduledFor,
    grace_deadline: '2026-09-14T08:15:00.000Z',
    owner_display_name: 'Rosa',
    owner_timezone: 'Asia/Manila',
    owner_last_synced_at: null,
    prompt_sent: false,
    alert_stages_sent: 0,
    ...overrides,
  }
}

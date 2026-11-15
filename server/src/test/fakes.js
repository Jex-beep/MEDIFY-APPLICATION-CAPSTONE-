/**
 * Fakes for the scheduler's collaborators.
 *
 * The repository fake keeps the same uniqueness guarantees as the real one —
 * a prompt claimed twice returns false, an alert stage issued twice answers
 * already_sent — because those constraints are the mechanism that stops the minute
 * cron from notifying people repeatedly. A fake that let duplicates through
 * would let the very bug it is meant to catch pass.
 */

export function createFakeRepo({
  doses = [],
  devices = {},
  timingRow = null,
  issue = null,
  lowStock = [],
  claim = null,
  duePurges = [],
  purge = null,
  dueWarnings = [],
  claimWarning = null,
  recordWarning = null,
  dueDeactivatedPurges = [],
  purgeDeactivated = null,
} = {}) {
  const claimedPrompts = new Set()
  const issuedStages = new Set()
  const issueCalls = []
  const promptDelivery = []
  const missed = []
  const topUps = []
  const claimCalls = []
  const claimedLowStock = new Set()
  const findPurgeCalls = []
  const purgeCalls = []
  const findWarningCalls = []
  const warningClaims = []
  const warningRecords = []
  const findDeactivatedPurgeCalls = []
  const deactivatedPurgeCalls = []

  /**
   * Plays claim_low_stock_warning. `claim(medicationId)` may script a result (or throw);
   * otherwise the fake claims once per medication for owner "rosa", like the stamp.
   */
  function defaultClaim(medicationId) {
    if (claimedLowStock.has(medicationId)) return { claimed: false, reason: 'already_notified' }
    claimedLowStock.add(medicationId)
    return {
      claimed: true,
      owner_id: 'rosa',
      payload: { medication_name: 'Metformin', remaining_units: 4, days_remaining: 2, is_out: false },
    }
  }

  /**
   * Plays issue_companion_alert. `issue(call)` may script a result (or throw); otherwise the
   * fake issues once per (dose, stage) to companion "miguel", like the alerts unique key.
   */
  function defaultIssue({ doseId, stage, unverified }) {
    const key = `${doseId}:${stage}`
    if (issuedStages.has(key)) return { issued: false, reason: 'already_sent' }
    issuedStages.add(key)
    return {
      issued: true,
      alert_id: `alert-${issuedStages.size}`,
      notice_id: `notice-${issuedStages.size}`,
      companion_id: 'miguel',
      payload: {
        primary_name: 'Rosa',
        medication_name: 'Metformin',
        dosage: '500 mg',
        scheduled_for: '2026-09-14T12:00:00.000Z',
        schedule_kind: 'clock',
        window_name: null,
        stage,
        unverified,
      },
    }
  }

  return {
    calls: {
      issueCalls, promptDelivery, missed, topUps, claimCalls, findPurgeCalls, purgeCalls,
      findWarningCalls, warningClaims, warningRecords, findDeactivatedPurgeCalls, deactivatedPurgeCalls,
    },

    async readTimingRow() {
      return timingRow
    },

    async findDueDoses() {
      return doses
    },

    async findDeviceTokens(accountId) {
      return devices[accountId] ?? []
    },

    async claimPrompt(dose) {
      if (claimedPrompts.has(dose.id)) return false
      claimedPrompts.add(dose.id)
      return true
    },

    async issueCompanionAlert(call, now) {
      issueCalls.push({ ...call, now })
      return issue ? issue(call) : defaultIssue(call)
    },

    async findLowStockMedications() {
      return lowStock
    },

    async claimLowStockWarning(medicationId, now) {
      claimCalls.push({ medicationId, now })
      return claim ? claim(medicationId) : defaultClaim(medicationId)
    },

    async markPromptDelivery(doseEventId, status) {
      promptDelivery.push({ doseEventId, status })
    },

    async topUpDoseEvents() {
      topUps.push(true)
      return 0
    },

    /** Plays find_due_account_purges: the scripted ids. */
    async findDuePurges(now, limit) {
      findPurgeCalls.push({ now, limit })
      return duePurges
    },

    /** Plays purge_account. `purge(id)` may script a result (or throw); default: purged. */
    async purgeAccount(id, now) {
      purgeCalls.push({ id, now })
      return purge ? purge(id) : { purged: true, notified: 0 }
    },

    /** Plays find_due_purge_warnings: the scripted ids. */
    async findDuePurgeWarnings(now, limit) {
      findWarningCalls.push({ now, limit })
      return dueWarnings
    },

    /** Plays claim_purge_warning. `claimWarning(id)` may script a result (or throw). */
    async claimPurgeWarning(id, now) {
      warningClaims.push({ id, now })
      if (claimWarning) return claimWarning(id)
      return {
        claimed: true,
        phone: '+639170000024',
        keep_until: '2027-12-15',
        deactivated_at: '2026-12-05T03:48:49.257116+00:00',
      }
    },

    /** Plays record_purge_warning_sent. `recordWarning(id)` may script a result (or throw). */
    async recordPurgeWarningSent(id, deactivatedAt, reference, now) {
      warningRecords.push({ id, deactivatedAt, reference, now })
      return recordWarning ? recordWarning(id) : { recorded: true }
    },

    /** Plays find_due_deactivated_purges: the scripted ids. */
    async findDueDeactivatedPurges(now, limit) {
      findDeactivatedPurgeCalls.push({ now, limit })
      return dueDeactivatedPurges
    },

    /** Plays purge_deactivated_account. `purgeDeactivated(id)` may script a result (or throw). */
    async purgeDeactivatedAccount(id, now) {
      deactivatedPurgeCalls.push({ id, now })
      return purgeDeactivated ? purgeDeactivated(id) : { purged: true, notified: 0 }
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
    grace_starts_at: scheduledFor,
    grace_deadline: '2026-09-14T08:15:00.000Z',
    owner_display_name: 'Rosa',
    owner_timezone: 'Asia/Manila',
    owner_last_synced_at: null,
    prompt_sent: false,
    alert_stages_sent: 0,
    has_alert_recipient: true,
    ...overrides,
  }
}

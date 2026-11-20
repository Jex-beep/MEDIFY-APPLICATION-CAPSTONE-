import { buildAlertPayload } from './alertCopy.js'
import { alertStageDue, isUnverified } from './graceEvaluator.js'

/**
 * Companion alerting (FR-32, FR-33, FR-34, NFR-15).
 *
 * The decision to alert is the database's: issue_companion_alert() locks the dose, re-checks
 * that it is still unresolved, picks the one active companion, and writes the alert record
 * together with the in-app notice that delivers it (C14-C17, C24). This loop only decides
 * which stage is due, asks for it, and then tries a push as an extra channel. A push result
 * never touches the alert record: "sent" means the in-app notice exists (C15).
 */

// 'stopped': the medicine was stopped, so the database refuses the escalation (it-15 D1).
const SKIP_REASONS = new Set([
  'already_sent',
  'resolved',
  'not_due',
  'before_pairing',
  'different_companion',
  'stopped',
])
const NO_COMPANION_REASONS = new Set(['no_companion', 'owner_inactive'])

function emptySummary() {
  return {
    considered: 0,
    sent: 0,
    escalated: 0,
    skipped: 0,
    failed: 0,
    noCompanion: 0,
    pushed: 0,
    pushFailed: 0,
  }
}

export function createAlertDispatcher({ repo, transport, timing, logger = console }) {
  async function push(result, row, summary) {
    const tokens = (await repo.findDeviceTokens(result.companion_id)).map((device) => device.fcm_token)
    if (tokens.length === 0) return
    try {
      await transport.send({ tokens, payload: buildAlertPayload(result.payload, row.owner_timezone) })
      summary.pushed += 1
    } catch (error) {
      // The in-app notice already stands; only the extra channel failed.
      logger.error(`[alert] push failed for dose ${row.id}: ${error.message}`)
      summary.pushFailed += 1
    }
  }

  async function handle(row, now, summary) {
    const dose = toDose(row)
    const stage = alertStageDue(dose, timing, now, row.alert_stages_sent)
    if (stage === 0) return

    summary.considered += 1
    if (row.has_alert_recipient === false) {
      summary.noCompanion += 1
      return
    }

    const unverified = isUnverified(dose, timing, row.owner_last_synced_at)
    const result = await repo.issueCompanionAlert({ doseId: row.id, stage, unverified }, now)

    if (!result?.issued) {
      if (NO_COMPANION_REASONS.has(result?.reason)) summary.noCompanion += 1
      else if (SKIP_REASONS.has(result?.reason)) summary.skipped += 1
      else summary.failed += 1
      return
    }

    summary.sent += 1
    if (stage === 2) summary.escalated += 1
    await push(result, row, summary)
  }

  return {
    async dispatch(doses, now) {
      const summary = emptySummary()
      for (const row of doses) {
        try {
          await handle(row, now, summary)
        } catch (error) {
          // One dose failing must never stop the alerts for everyone else.
          logger.error(`[alert] could not issue the alert for dose ${row.id}: ${error.message}`)
          summary.failed += 1
        }
      }
      return summary
    },
  }
}

function toDose(row) {
  return {
    id: row.id,
    status: row.status,
    scheduledFor: row.scheduled_for,
    windowEndsAt: row.window_ends_at,
    priority: row.priority,
  }
}

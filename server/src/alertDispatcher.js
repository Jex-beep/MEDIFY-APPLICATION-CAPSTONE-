import { alertStageDue, buildAlertPayload, isUnverified } from './graceEvaluator.js'

/**
 * Companion alerting (FR-32, FR-33, FR-34, NFR-15, NFR-18).
 *
 * This is the single place the alert payload is built, and therefore the single
 * place to audit what is disclosed about a user to another person. Dosage and
 * priority are never included; the medication name appears only where the user
 * has enabled disclosure for that specific medication.
 *
 * The alert reaches a device other than the one where the dose was missed,
 * which is the property the whole architecture exists to preserve: ignoring it
 * does not prevent it from arriving.
 */
export function createAlertDispatcher({ repo, transport, timing, logger = console }) {
  return {
    async dispatch(doses, now) {
      const summary = {
        considered: 0,
        sent: 0,
        escalated: 0,
        skipped: 0,
        failed: 0,
        noCompanion: 0,
      }

      for (const row of doses) {
        const dose = toDose(row)
        const stage = alertStageDue(dose, timing, now, row.alert_stages_sent)
        if (stage === 0) continue

        summary.considered += 1

        // Only an accepted, unpaused pairing is alerted. A paused pairing must
        // actually go quiet, or the user's control over the arrangement (FR-24)
        // would be nominal.
        const pairing = await repo.findActivePairing(row.owner_id)
        if (!pairing) {
          summary.noCompanion += 1
          continue
        }

        const unverified = isUnverified(dose, timing, row.owner_last_synced_at)
        const disclosedName = row.disclose_name_in_alerts === true

        // Claim the stage before sending. The unique constraint on
        // (dose_event_id, stage) is what holds the two-stage limit of FR-33
        // even if two passes overlap.
        const alertId = await repo.claimAlertStage(
          { dose: row, pairingId: pairing.id, stage, unverified, disclosedName },
          now,
        )
        if (!alertId) {
          summary.skipped += 1
          continue
        }

        const tokens = (await repo.findDeviceTokens(pairing.companion_id)).map(
          (device) => device.fcm_token,
        )

        if (tokens.length === 0) {
          // The companion has no device registered. The alert record stands as
          // evidence that the condition occurred and could not be delivered.
          logger.warn(
            `[alert] companion ${pairing.companion_id} has no registered device`,
          )
          await repo.markAlertDelivery(alertId, 'failed')
          summary.failed += 1
          continue
        }

        const payload = buildAlertPayload({
          primaryUserDisplayName: row.owner_display_name,
          medicationName: row.medication_name,
          discloseMedicationName: disclosedName,
          unverified,
        })

        try {
          await transport.send({ tokens, payload })
          await repo.markAlertDelivery(alertId, 'sent')
          summary.sent += 1
          if (stage === 2) summary.escalated += 1
        } catch (error) {
          logger.error(`[alert] send failed for dose ${row.id}: ${error.message}`)
          await repo.markAlertDelivery(alertId, 'failed')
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

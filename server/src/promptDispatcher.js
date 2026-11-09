import { needsPrompt } from './graceEvaluator.js'

/**
 * Due-dose prompts to the primary user (FR-27, FR-29).
 *
 * The prompt is a route to the confirmation control, not a record of anything.
 * Nothing here writes to the dose history — that happens only when the user
 * confirms, which is the distinction the whole system rests on.
 */
export function createPromptDispatcher({ repo, transport, logger = console }) {
  return {
    /**
     * Sends a prompt for each dose that has fallen due and not been dealt with.
     *
     * The dispatch record is claimed before the send, so the minute-cron cannot
     * prompt the same dose twice; a failure after the claim loses one
     * notification rather than producing a stream of them.
     */
    async dispatch(doses, now) {
      const summary = { considered: 0, sent: 0, skipped: 0, failed: 0 }

      for (const dose of doses) {
        if (!needsPrompt(toDose(dose), now, dose.prompt_sent)) continue
        summary.considered += 1

        const claimed = await repo.claimPrompt(dose, now)
        if (!claimed) {
          // Another pass got there first. Not an error.
          summary.skipped += 1
          continue
        }

        const tokens = (await repo.findDeviceTokens(dose.owner_id)).map(
          (device) => device.fcm_token,
        )

        if (tokens.length === 0) {
          // No registered device yet — the web client has no push channel. The
          // record stands so the dose is not prompted again once one appears.
          await repo.markPromptDelivery(dose.id, 'failed')
          summary.failed += 1
          continue
        }

        try {
          await transport.send({
            tokens,
            payload: buildPromptPayload(dose),
          })
          await repo.markPromptDelivery(dose.id, 'sent')
          summary.sent += 1
        } catch (error) {
          logger.error(`[prompt] send failed for dose ${dose.id}: ${error.message}`)
          await repo.markPromptDelivery(dose.id, 'failed')
          summary.failed += 1
        }
      }

      return summary
    },
  }
}

/**
 * The prompt names the medication.
 *
 * This is the user's own device and their own information, so the withholding
 * that governs a companion alert (NFR-18) does not apply here — a prompt that
 * did not say what to take would be useless to someone on several medications.
 */
export function buildPromptPayload(dose) {
  return {
    title: 'Time for your medicine',
    body: `${dose.medication_name} is due. Open Medify to confirm you have taken it.`,
    data: {
      kind: 'due_dose',
      doseEventId: dose.id,
      medicationId: dose.medication_id,
    },
  }
}

/** The view returns snake_case; the evaluator works in camelCase. */
function toDose(row) {
  return {
    id: row.id,
    status: row.status,
    scheduledFor: row.scheduled_for,
    windowEndsAt: row.window_ends_at,
    priority: row.priority,
  }
}

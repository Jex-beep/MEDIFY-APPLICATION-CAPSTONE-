import { smsText } from './smsCopy.js'

/** Texts taken per pass. The rest wait for the next minute, oldest first. */
export const SMS_BATCH = 50

/** A run of digits that could be a phone number, with spaces, dashes or a leading +. */
const NUMBER_LIKE = /\+?\d[\d\s-]{6,}\d/g

function cleanError(error) {
  const text = error instanceof Error ? error.message : String(error ?? 'unknown error')
  return text.replace(NUMBER_LIKE, '[number]').slice(0, 200)
}

/**
 * Hands queued texts to the SMS gateway (FR-27, FR-32, FR-33, FR-30c, FR-06; it-13 D8).
 *
 * The database decides which texts may still go: claim_sms_batch re-checks every one at the
 * moment of hand-off (a prompt for a dose confirmed since, an alert for a pairing that ended)
 * and hands out the current number. This loop only builds the text, sends it, and records the
 * gateway's answer with the time after the answer (NFR-06 and NFR-09 are measured there).
 *
 * An error from the gateway is recorded as an error, and the database queues the text again
 * for the next pass (up to five tries). A text that cannot be built is recorded the same way
 * and is never sent half-built. One text failing never stops the rest.
 *
 * Logs counts only: never a number, a name or a medicine.
 */
export function createSmsDispatcher({ repo, sms, logger = console, clock = () => new Date() }) {
  async function record(message, outcome, { reference = null, error = null } = {}) {
    await repo.recordSmsResult(
      { id: message.id, attempt: message.attempt, outcome, gateway: sms.name, reference, error },
      clock(),
    )
  }

  async function sendOne(message) {
    let body
    try {
      body = smsText(message)
    } catch (error) {
      await record(message, 'error', { error: cleanError(error) })
      return 'errors'
    }

    let answer
    try {
      answer = await sms.send({ to: message.phone, body })
    } catch (error) {
      await record(message, 'error', { error: cleanError(error) })
      return 'errors'
    }

    const accepted = answer?.accepted === true
    await record(message, accepted ? 'accepted' : 'not_accepted', { reference: answer?.reference ?? null })
    return accepted ? 'accepted' : 'notAccepted'
  }

  return {
    async dispatch(now) {
      const batch = await repo.claimSmsBatch(now, SMS_BATCH)
      const messages = Array.isArray(batch) ? batch : []
      const summary = { claimed: messages.length, accepted: 0, notAccepted: 0, errors: 0 }

      for (const message of messages) {
        try {
          summary[await sendOne(message)] += 1
        } catch {
          // Recording failed. The text stays "sending" and is taken again after 5 minutes.
          summary.errors += 1
        }
      }

      if (summary.claimed > 0) {
        logger.info(
          `[sms] handed over ${summary.claimed}: accepted ${summary.accepted}, ` +
            `not accepted ${summary.notAccepted}, errors ${summary.errors}`,
        )
      }
      return summary
    },
  }
}

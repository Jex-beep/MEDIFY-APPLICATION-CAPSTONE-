/**
 * SMS delivery (FR-05a purge warning; later the prompts and alerts).
 *
 * The single module through which a text message is handed to a gateway, with the gateway's
 * answer returned to the caller so it can be recorded. A gateway has one method, send(), and
 * one fact about itself, `delivers`: whether a message it accepts really reaches a phone.
 *
 * That fact matters because the purge of a deactivated account is irreversible and is only
 * allowed after its warning was accepted. The log driver reaches no phone, so by default it
 * accepts nothing and nothing is ever purged on the strength of a log line.
 */

/** The last four digits only: enough to follow a test, not enough to identify a person. */
function tail(number) {
  return String(number ?? '')
    .replace(/\D/g, '')
    .slice(-4)
}

/**
 * Records what would have been sent. This is the default.
 *
 * `countsAsSent` is for local testing of the whole warning-then-purge flow without an SMS
 * account. It must stay off anywhere real people's accounts live.
 */
export function createLogSmsGateway({ logger = console, countsAsSent = false } = {}) {
  const sent = []

  return {
    name: 'log',
    delivers: countsAsSent,
    async send({ to, body }) {
      sent.push({ to, body, at: new Date().toISOString() })
      logger.info(`[sms:log] would text the number ending ${tail(to)}: ${body}`)
      return countsAsSent
        ? { accepted: true, reference: `log-${sent.length}` }
        : { accepted: false, reference: null }
    },
    /** Test and diagnostic access to what this driver captured. */
    inspect: () => sent,
  }
}

/**
 * Semaphore. Deliberately unimplemented until an account exists. It throws instead of
 * pretending, so a misconfigured deployment fails loudly and no warning is recorded as sent.
 */
export function createSemaphoreSmsGateway() {
  return {
    name: 'semaphore',
    delivers: true,
    async send() {
      throw new Error(
        'The Semaphore SMS gateway is not implemented yet. Set SMS_DRIVER=log until an account exists.',
      )
    },
  }
}

export function createSmsGateway(driver, options = {}) {
  switch (driver) {
    case 'semaphore':
      return createSemaphoreSmsGateway(options)
    case 'log':
      return createLogSmsGateway(options)
    default:
      throw new Error(`Unknown SMS_DRIVER "${driver}". Use "log" or "semaphore".`)
  }
}

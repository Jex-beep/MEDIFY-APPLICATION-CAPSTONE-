/**
 * Push delivery.
 *
 * The transport is an interface with one method, so that the whole dispatch
 * pipeline can be built and tested before a Firebase project exists. Swapping
 * the log driver for the Firebase one changes nothing above this file — which
 * is also what makes adding an iOS client later a matter of a second transport
 * rather than a change to the alerting logic.
 */

/**
 * Records what would have been sent, and reports success.
 *
 * This is the default. Without a push credential the server still evaluates
 * grace periods, writes the alert record and produces the timing evidence for
 * NFR-06 and NFR-09 — everything except the final hop to a handset.
 */
export function createLogTransport({ logger = console } = {}) {
  const sent = []

  return {
    name: 'log',
    async send({ tokens, payload }) {
      sent.push({ tokens, payload, at: new Date().toISOString() })
      logger.info(
        `[push:log] would send to ${tokens.length} device(s): ${payload.body}`,
      )
      return { delivered: tokens.length, failed: 0 }
    },
    /** Test and diagnostic access to what this driver captured. */
    inspect: () => sent,
  }
}

/**
 * Firebase Cloud Messaging.
 *
 * Deliberately unimplemented. It is wired in at Phase 7 alongside the Flutter
 * client, because a companion alert has nowhere to land until an Android app
 * has registered a token. Throwing here rather than silently doing nothing
 * means a misconfigured deployment fails loudly instead of quietly dropping
 * every alert.
 */
export function createFcmTransport() {
  return {
    name: 'fcm',
    async send() {
      throw new Error(
        'The Firebase transport is not implemented yet. ' +
          'Set PUSH_DRIVER=log until the mobile client exists.',
      )
    },
  }
}

export function createTransport(driver, options = {}) {
  switch (driver) {
    case 'fcm':
      return createFcmTransport(options)
    case 'log':
      return createLogTransport(options)
    default:
      throw new Error(`Unknown PUSH_DRIVER "${driver}". Use "log" or "fcm".`)
  }
}

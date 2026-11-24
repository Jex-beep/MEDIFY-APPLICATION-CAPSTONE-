import 'dotenv/config'

import { parseHookSecrets } from '../auth/webhookSignature.js'

/**
 * Server configuration, validated at startup.
 *
 * The service-role key lives here and nowhere else. It bypasses row-level
 * security by design, because grace-period evaluation must examine every
 * account's doses — no policy could permit that without also permitting
 * cross-account reads by clients (docs/decisions.md, D-06). It must never be
 * placed in a client build or committed.
 *
 * The same goes for SEMAPHORE_API_KEY and SEND_SMS_HOOK_SECRET (it-17 D3): read
 * here, passed to the module that needs them, and never echoed in a message.
 */

const SEMAPHORE_ROUTES = new Set(['regular', 'priority'])
const SENDER_NAME = /^[A-Za-z0-9 ]{1,11}$/

const trimmed = (value) => {
  const text = typeof value === 'string' ? value.trim() : ''
  return text === '' ? null : text
}

/** SMS settings: the gateway's key, sender name and route, and the hook's keys. */
function readSms(raw, missing, invalid) {
  const smsDriver = raw.SMS_DRIVER ?? 'log'
  const apiKey = trimmed(raw.SEMAPHORE_API_KEY)
  if (smsDriver === 'semaphore' && !apiKey) missing.push('SEMAPHORE_API_KEY')

  const senderName = trimmed(raw.SEMAPHORE_SENDER_NAME)
  if (senderName && !SENDER_NAME.test(senderName)) invalid.push('SEMAPHORE_SENDER_NAME')

  const route = trimmed(raw.SEMAPHORE_ROUTE) ?? 'regular'
  if (!SEMAPHORE_ROUTES.has(route)) invalid.push('SEMAPHORE_ROUTE')

  let smsHookKeys = null
  const secret = trimmed(raw.SEND_SMS_HOOK_SECRET)
  if (secret) {
    try {
      smsHookKeys = parseHookSecrets(secret)
    } catch {
      invalid.push('SEND_SMS_HOOK_SECRET')
    }
  }

  return { smsDriver, semaphore: { apiKey, senderName, route }, smsHookKeys }
}

export function readEnv(raw = process.env) {
  const missing = []
  const invalid = []

  const supabaseUrl = raw.SUPABASE_URL?.trim()
  const serviceRoleKey = raw.SUPABASE_SERVICE_ROLE_KEY?.trim()

  if (!supabaseUrl) missing.push('SUPABASE_URL')
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY')
  const sms = readSms(raw, missing, invalid)

  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      message:
        `The Medify server is missing required configuration: ${missing.join(', ')}. ` +
        'Copy server/.env.example to server/.env and fill it in.',
    }
  }
  if (invalid.length > 0) {
    return {
      ok: false,
      invalid,
      message:
        `The Medify server has invalid configuration: ${invalid.join(', ')}. ` +
        'See server/.env.example for the expected form.',
    }
  }

  return {
    ok: true,
    env: {
      supabaseUrl,
      serviceRoleKey,
      port: Number(raw.PORT ?? 8787),
      // Every minute, per NFR-06 and NFR-09: a prompt or an alert must leave
      // within 60 seconds of becoming due, so the sweep cannot be less frequent.
      cronExpression: raw.SCHEDULER_CRON ?? '* * * * *',
      // Without a push credential the server still evaluates and records
      // everything; it simply logs what it would have sent. That is what makes
      // the whole pipeline testable before a Firebase project exists.
      pushDriver: raw.PUSH_DRIVER ?? 'log',
      // FR-05a. "log" reaches no phone, so by default it accepts no text and no deactivated
      // account is ever erased. SMS_LOG_COUNTS_AS_SENT=true is for local testing only.
      smsDriver: sms.smsDriver,
      smsLogCountsAsSent: raw.SMS_LOG_COUNTS_AS_SENT === 'true',
      semaphore: sms.semaphore,
      // The send-SMS hook is served only when its secret is set.
      smsHookKeys: sms.smsHookKeys,
      logLevel: raw.LOG_LEVEL ?? 'info',
    },
  }
}

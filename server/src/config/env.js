import 'dotenv/config'

/**
 * Server configuration, validated at startup.
 *
 * The service-role key lives here and nowhere else. It bypasses row-level
 * security by design, because grace-period evaluation must examine every
 * account's doses — no policy could permit that without also permitting
 * cross-account reads by clients (docs/decisions.md, D-06). It must never be
 * placed in a client build or committed.
 */

export function readEnv(raw = process.env) {
  const missing = []

  const supabaseUrl = raw.SUPABASE_URL?.trim()
  const serviceRoleKey = raw.SUPABASE_SERVICE_ROLE_KEY?.trim()

  if (!supabaseUrl) missing.push('SUPABASE_URL')
  if (!serviceRoleKey) missing.push('SUPABASE_SERVICE_ROLE_KEY')

  if (missing.length > 0) {
    return {
      ok: false,
      missing,
      message:
        `The Medify server is missing required configuration: ${missing.join(', ')}. ` +
        'Copy server/.env.example to server/.env and fill it in.',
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
      smsDriver: raw.SMS_DRIVER ?? 'log',
      smsLogCountsAsSent: raw.SMS_LOG_COUNTS_AS_SENT === 'true',
      logLevel: raw.LOG_LEVEL ?? 'info',
    },
  }
}

import { createAccountPurger } from './accountPurger.js'
import { createSendSmsHook } from './auth/sendSmsHook.js'
import { createApp } from './app.js'
import { createAlertDispatcher } from './alertDispatcher.js'
import { createLowStockDispatcher } from './lowStockDispatcher.js'
import { createMissedReporter } from './missedReporter.js'
import { createPromptDispatcher } from './promptDispatcher.js'
import { createPurgeWarner } from './purgeWarner.js'
import { createScheduler } from './scheduler.js'
import { createSmsDispatcher } from './smsDispatcher.js'
import { createSmsLedgerCleaner } from './smsLedgerCleaner.js'
import { createTimingLoader } from './config/timing.js'
import { readEnv } from './config/env.js'
import { createReportRepository } from './db/reportRepository.js'
import { createRepository } from './db/repository.js'
import { createRetentionRepository } from './db/retentionRepository.js'
import { createSmsRepository } from './db/smsRepository.js'
import { createTransport } from './transport/pushTransport.js'
import { createSmsGateway } from './transport/smsGateway.js'

/**
 * Composition root. Everything above this file takes its collaborators as
 * arguments, which is what lets the whole pipeline be tested without a
 * database or a push credential.
 */
async function main() {
  const config = readEnv()
  if (!config.ok) {
    console.error(config.message)
    process.exit(1)
  }
  const env = config.env

  const repo = createRepository(env)
  const transport = createTransport(env.pushDriver)
  const sms = createSmsGateway(env.smsDriver, { countsAsSent: env.smsLogCountsAsSent, ...env.semaphore })
  const retentionRepo = { ...repo, ...createRetentionRepository(env) }
  const reportRepo = { ...repo, ...createReportRepository(env) }
  const smsRepo = createSmsRepository(env)

  const timingLoader = createTimingLoader(() => repo.readTimingRow(), {
    onError: (error) =>
      console.error(`[timing] falling back to defaults: ${error.message}`),
  })
  const timing = await timingLoader.load()

  const scheduler = createScheduler({
    repo,
    timing,
    promptDispatcher: createPromptDispatcher({ repo, transport }),
    alertDispatcher: createAlertDispatcher({ repo, transport, timing }),
    lowStockDispatcher: createLowStockDispatcher({ repo, transport, timing }),
    accountPurger: createAccountPurger({ repo: retentionRepo }),
    purgeWarner: createPurgeWarner({ repo: retentionRepo, sms }),
    smsDispatcher: createSmsDispatcher({ repo: smsRepo, sms }),
    smsLedgerCleaner: createSmsLedgerCleaner({ repo: smsRepo }),
    missedReporter: createMissedReporter({ repo: reportRepo, transport }),
  })

  scheduler.start(env.cronExpression)

  const smsHook = env.smsHookKeys ? createSendSmsHook({ keys: env.smsHookKeys, sms }) : null
  const app = createApp({ scheduler, smsHook })
  const server = app.listen(env.port, () => {
    console.info(
      `[medify] scheduler listening on :${env.port}, push driver "${transport.name}", ` +
        `SMS driver "${sms.name}" ${smsModeNote(sms)}; ` +
        `send-SMS hook ${smsHook ? 'on at /hooks/send-sms' : 'off'}`,
    )
  })

  const shutdown = (signal) => {
    console.info(`[medify] ${signal} received, shutting down`)
    scheduler.stop()
    server.close(() => process.exit(0))
  }
  process.on('SIGTERM', () => shutdown('SIGTERM'))
  process.on('SIGINT', () => shutdown('SIGINT'))
}

/** Says at start-up whether texts reach anyone, and whether a deactivated account can be erased. */
function smsModeNote(sms) {
  if (!sms.delivers) return '(texts are only logged, none is sent: no deactivated account is erased)'
  if (sms.name === 'log') return '(LOCAL TESTING ONLY: a logged text counts as sent)'
  return ''
}

main().catch((error) => {
  console.error(`[medify] failed to start: ${error.message}`)
  process.exit(1)
})

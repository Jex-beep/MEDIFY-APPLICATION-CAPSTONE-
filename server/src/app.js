import express from 'express'

/**
 * The HTTP surface, which is deliberately tiny.
 *
 * The backend platform already provides authenticated data access, so this
 * server is not a general API. It exists to run a scheduled process, and it
 * exposes only the few endpoints that process needs: a health check, and the
 * controlled trigger used during the evaluation described in Chapter 3.
 */
export function createApp({ scheduler, logger = console }) {
  const app = express()
  app.use(express.json({ limit: '16kb' }))
  app.disable('x-powered-by')

  /** Liveness, plus enough detail to see a stalled or failing sweep. */
  app.get('/health', (_req, res) => {
    const status = scheduler.status()
    res.json({
      ok: true,
      service: 'medify-scheduler',
      scheduler: status,
      time: new Date().toISOString(),
    })
  })

  /**
   * Runs one sweep immediately.
   *
   * Used to demonstrate grace-period evaluation and companion alerting during
   * testing without waiting for a real dose to fall due. It performs exactly
   * what the cron does — the same code path, no shortcut — so what a respondent
   * sees is the real mechanism.
   *
   * Guarded by a shared secret, because an open endpoint that dispatches
   * notifications to real people is not something to leave on the internet.
   */
  app.post('/internal/run-sweep', async (req, res) => {
    const expected = process.env.SWEEP_TRIGGER_TOKEN
    if (!expected) {
      return res.status(503).json({
        ok: false,
        error: 'SWEEP_TRIGGER_TOKEN is not configured, so the trigger is disabled.',
      })
    }
    if (req.get('x-sweep-token') !== expected) {
      logger.warn('[api] rejected run-sweep with a bad or missing token')
      return res.status(401).json({ ok: false, error: 'Unauthorised.' })
    }

    const result = await scheduler.runOnce()
    res.json({ ok: true, result })
  })

  app.use((_req, res) => res.status(404).json({ ok: false, error: 'Not found.' }))

  return app
}

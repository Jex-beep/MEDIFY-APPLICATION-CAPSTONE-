/**
 * Erases a participant's account at once on their request (it-15 D4; paper pp. 121, 123).
 * Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY from server/.env. Runbook:
 * docs/dev/participant-erasure.md. Never use it for a request made in the app, which follows
 * the 30 days of FR-05.
 */
import { readEnv } from '../src/config/env.js'
import { createErasureRepository } from '../src/db/erasureRepository.js'
import { EXIT, runEraseCommand } from '../src/erasure/eraseAccountCommand.js'

const config = readEnv()
if (!config.ok) {
  console.error(config.message)
  process.exit(EXIT.USAGE)
}

const code = await runEraseCommand(process.argv.slice(2), {
  repo: createErasureRepository(config.env),
  out: (line) => console.info(line),
})
process.exit(code)

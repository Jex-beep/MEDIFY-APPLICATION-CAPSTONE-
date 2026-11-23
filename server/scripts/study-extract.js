/**
 * Writes the de-identified analysis extract (it-16 D6; paper pp. 121-122). Reads SUPABASE_URL
 * and SUPABASE_SERVICE_ROLE_KEY from server/.env. Runbook: docs/dev/study-extract.md.
 */
import { access, readFile, writeFile } from 'node:fs/promises'

import { readEnv } from '../src/config/env.js'
import { createExtractRepository } from '../src/db/extractRepository.js'
import { EXIT, runExtractCommand } from '../src/extract/studyExtractCommand.js'

const config = readEnv()
if (!config.ok) {
  console.error(config.message)
  process.exit(EXIT.USAGE)
}

const io = {
  readText: (path) => readFile(path, 'utf8'),
  exists: (path) =>
    access(path).then(
      () => true,
      () => false,
    ),
  // 'wx' fails with EEXIST instead of replacing a file; 0o600: readable by its owner only.
  writeNew: (path, text) => writeFile(path, text, { encoding: 'utf8', flag: 'wx', mode: 0o600 }),
}

const code = await runExtractCommand(process.argv.slice(2), {
  repo: createExtractRepository(config.env),
  io,
  out: (line) => console.info(line),
})
process.exit(code)

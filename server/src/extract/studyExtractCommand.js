/**
 * The de-identified analysis extract (it-16 D6; paper pp. 121-122), run by a researcher with
 * the deployment's credentials:
 *
 *   npm run study-extract --prefix server -- --codes <codes.csv> --out <extract.csv>
 *
 * The codes file (header `phone,code`) maps each participant's number to their respondent
 * code. The database function `study_extract` decides every column; this only reads the codes
 * file, passes it on unchanged in shape, and writes the answer as CSV. It never prints or
 * writes a number, and never overwrites a file.
 */

export const EXIT = Object.freeze({ OK: 0, REFUSED: 1, USAGE: 2 })

/** The D5 columns, in order. A key outside this list is never written. */
export const COLUMNS = Object.freeze([
  'message_kind',
  'notice_kind',
  'respondent_code',
  'subject_code',
  'stage',
  'unverified',
  'queued_at',
  'handed_off_at',
  'seconds_to_hand_off',
  'gateway_status',
  'cancel_reason',
  'attempts',
  'alert_dispatched_at',
  'alert_delivery_status',
  'read_in_app_at',
])

export const USAGE = [
  'Usage:',
  '  npm run study-extract --prefix server -- --codes <codes.csv> --out <extract.csv>',
  'The codes file has the header "phone,code" and one participant per line.',
  'The output file must not exist yet. See docs/dev/study-extract.md.',
].join('\n')

const FLAGS = new Set(['codes', 'out'])
const CRLF = '\r\n'
// A run of digits long enough to be part of a mobile number, with spaces, dashes or a +.
const DIGIT_RUN = /\+?\d[\d\s-]{5,}\d/g

function readPairs(argv) {
  const values = {}
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]
    if (!arg.startsWith('--')) return { error: `Unexpected value: ${arg}` }
    const eq = arg.indexOf('=')
    const name = eq === -1 ? arg.slice(2) : arg.slice(2, eq)
    let value = eq === -1 ? argv[i + 1] : arg.slice(eq + 1)
    if (eq === -1) i += 1
    if (!FLAGS.has(name)) return { error: `Unknown option: --${name}` }
    if (name in values) return { error: `--${name} was given twice.` }
    value = value?.trim()
    if (!value || value.startsWith('--')) return { error: `--${name} needs a value.` }
    values[name] = value
  }
  return { values }
}

export function parseExtractArgs(argv) {
  const { values, error } = readPairs(argv)
  if (error) return { ok: false, message: error }
  if (!values.codes) return { ok: false, message: '--codes is required.' }
  if (!values.out) return { ok: false, message: '--out is required.' }
  if (values.codes === values.out) return { ok: false, message: '--out must be a different file from --codes.' }
  return { ok: true, codesPath: values.codes, outPath: values.out }
}

/** One CSV line into its fields (RFC 4180 quoting; a codes line never spans lines). */
function splitCsvLine(line) {
  const fields = []
  let field = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (ch === '"') {
        quoted = false
      } else {
        field += ch
      }
    } else if (ch === '"') {
      quoted = true
    } else if (ch === ',') {
      fields.push(field)
      field = ''
    } else {
      field += ch
    }
  }
  fields.push(field)
  return fields.map((f) => f.trim())
}

/**
 * The codes file into `[{ phone, code }]`. Checks only the shape; the database checks each
 * number and code (MDV01). A message names a line, never its contents.
 */
export function parseCodesCsv(text) {
  const lines = String(text).replace(/^\uFEFF/, '').split(/\r?\n/)
  const header = splitCsvLine(lines[0] ?? '').map((h) => h.toLowerCase())
  if (header.length !== 2 || header[0] !== 'phone' || header[1] !== 'code') {
    return { ok: false, message: 'The codes file must start with the header line "phone,code".' }
  }
  const entries = []
  for (let i = 1; i < lines.length; i += 1) {
    if (lines[i].trim() === '') continue
    const fields = splitCsvLine(lines[i])
    if (fields.length !== 2 || !fields[0] || !fields[1]) {
      return { ok: false, message: `The codes file has a bad entry on line ${i + 1}: it needs a number and a code.` }
    }
    entries.push({ phone: fields[0], code: fields[1] })
  }
  if (entries.length === 0) return { ok: false, message: 'The codes file lists no participants.' }
  return { ok: true, entries }
}

function csvField(value) {
  if (value === null || value === undefined) return ''
  const text = String(value)
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** The rows as CSV: a header, then exactly COLUMNS in order, CRLF line ends. */
export function toCsv(rows) {
  const lines = [COLUMNS.join(','), ...rows.map((row) => COLUMNS.map((c) => csvField(row?.[c])).join(','))]
  return lines.join(CRLF) + CRLF
}

/** An error message with anything that could be a number masked. */
function safeMessage(error) {
  return String(error?.message ?? error).replace(DIGIT_RUN, '[number]')
}

async function readCodes(io, path, out) {
  let text
  try {
    text = await io.readText(path)
  } catch (error) {
    out(`Nothing was written: the codes file could not be read (${error?.code ?? 'error'}).`)
    return null
  }
  const parsed = parseCodesCsv(text)
  if (!parsed.ok) {
    out(`Nothing was written: ${parsed.message}`)
    return null
  }
  return parsed.entries
}

async function fetchExtract(repo, entries, out) {
  try {
    return await repo.studyExtract(entries)
  } catch (error) {
    if (error?.code === 'MDV01') {
      out(`Nothing was written: the codes file was refused: ${safeMessage(error)}.`)
    } else {
      out(`Nothing was written: ${safeMessage(error)}`)
    }
    return null
  }
}

function describe(answer, outPath, out) {
  const n = answer.rows.length
  out(`Wrote ${n} ${n === 1 ? 'row' : 'rows'} to ${outPath}.`)
  if (answer.unmatched.length > 0) {
    out(`No account for these codes: ${answer.unmatched.join(', ')}`)
  }
}

/**
 * `io`: { readText(path), exists(path), writeNew(path, text) } where writeNew fails with
 * EEXIST rather than replace a file. `repo.studyExtract(entries)` -> { unmatched, rows }.
 */
export async function runExtractCommand(argv, { repo, io, out }) {
  const parsed = parseExtractArgs(argv)
  if (!parsed.ok) {
    out(parsed.message)
    out(USAGE)
    return EXIT.USAGE
  }
  const refuseExisting = () => {
    out(`Nothing was written: ${parsed.outPath} already exists. Choose a new file name.`)
    return EXIT.REFUSED
  }
  if (await io.exists(parsed.outPath)) return refuseExisting()

  const entries = await readCodes(io, parsed.codesPath, out)
  if (!entries) return EXIT.REFUSED
  const answer = await fetchExtract(repo, entries, out)
  if (!answer) return EXIT.REFUSED

  try {
    await io.writeNew(parsed.outPath, toCsv(answer.rows))
  } catch (error) {
    if (error?.code === 'EEXIST') return refuseExisting()
    out(`Nothing was written: ${safeMessage(error)}`)
    return EXIT.REFUSED
  }
  describe(answer, parsed.outPath, out)
  return EXIT.OK
}

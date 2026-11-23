import { describe, expect, test } from 'vitest'

import {
  COLUMNS,
  EXIT,
  parseCodesCsv,
  parseExtractArgs,
  runExtractCommand,
  toCsv,
} from './studyExtractCommand.js'

const CODES_FILE = 'phone,code\r\n0917 000 0001,P01\r\n09170000002,P02\r\n\r\n'
const ROW = {
  message_kind: 'companion_alert',
  notice_kind: null,
  respondent_code: 'P02',
  subject_code: 'P01',
  stage: 1,
  unverified: false,
  queued_at: '2026-11-20T08:00:01.5+00:00',
  handed_off_at: '2026-11-20T08:00:03+00:00',
  seconds_to_hand_off: 2.125,
  gateway_status: 'accepted',
  cancel_reason: null,
  attempts: 1,
  alert_dispatched_at: '2026-11-20T08:00:00+00:00',
  alert_delivery_status: 'delivered',
  read_in_app_at: null,
}

function fakeIo({ codes = CODES_FILE, existing = [], readFails = false } = {}) {
  const written = new Map()
  return {
    written,
    async readText(path) {
      if (readFails) throw Object.assign(new Error(`ENOENT: no such file, open '${path}'`), { code: 'ENOENT' })
      return codes
    },
    async exists(path) {
      return existing.includes(path) || written.has(path)
    },
    async writeNew(path, text) {
      if (existing.includes(path) || written.has(path)) {
        throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' })
      }
      written.set(path, text)
    },
  }
}

function fakeRepo({ answer = { unmatched: [], rows: [ROW] }, fail } = {}) {
  const calls = []
  return {
    calls,
    async studyExtract(entries) {
      calls.push(entries)
      if (fail) throw fail
      return answer
    },
  }
}

async function run(argv, { io = fakeIo(), repo = fakeRepo() } = {}) {
  const lines = []
  const code = await runExtractCommand(argv, { repo, io, out: (line) => lines.push(line) })
  return { code, io, repo, text: lines.join('\n') }
}

const ARGS = ['--codes', 'codes.csv', '--out', 'extract.csv']

describe('the extract columns (it-16 D5)', () => {
  test('are exactly the D5 list, in order', () => {
    expect(COLUMNS).toEqual([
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
  })
})

describe('parseExtractArgs (it-16 D6)', () => {
  test('needs --codes and --out', () => {
    expect(parseExtractArgs(ARGS)).toEqual({ ok: true, codesPath: 'codes.csv', outPath: 'extract.csv' })
    expect(parseExtractArgs(['--codes=a.csv', '--out=b.csv'])).toEqual({ ok: true, codesPath: 'a.csv', outPath: 'b.csv' })
    expect(parseExtractArgs(['--codes', 'a.csv'])).toMatchObject({ ok: false })
    expect(parseExtractArgs(['--out', 'b.csv'])).toMatchObject({ ok: false })
  })

  test('refuses unknown, repeated, valueless and stray arguments', () => {
    expect(parseExtractArgs([...ARGS, '--phone', '0917'])).toMatchObject({ ok: false, message: 'Unknown option: --phone' })
    expect(parseExtractArgs([...ARGS, '--out', 'c.csv'])).toMatchObject({ ok: false, message: '--out was given twice.' })
    expect(parseExtractArgs(['--codes', '--out', 'b.csv'])).toMatchObject({ ok: false, message: '--codes needs a value.' })
    expect(parseExtractArgs(['codes.csv'])).toMatchObject({ ok: false })
  })

  test('refuses the same file for both', () => {
    expect(parseExtractArgs(['--codes', 'x.csv', '--out', 'x.csv'])).toMatchObject({ ok: false })
  })
})

describe('parseCodesCsv (it-16 D6)', () => {
  test('reads a phone,code header, then one entry per line; blank lines skipped', () => {
    expect(parseCodesCsv(CODES_FILE)).toEqual({
      ok: true,
      entries: [
        { phone: '0917 000 0001', code: 'P01' },
        { phone: '09170000002', code: 'P02' },
      ],
    })
  })

  test('accepts a byte-order mark, LF endings, spaces around values and quoted values', () => {
    const text = '\uFEFF Phone , Code \n"0917 000 0001", P01\n'
    expect(parseCodesCsv(text)).toEqual({ ok: true, entries: [{ phone: '0917 000 0001', code: 'P01' }] })
  })

  test('refuses a wrong header, a short or long line and an empty list, naming only the line', () => {
    expect(parseCodesCsv('number,code\n09170000001,P01\n')).toMatchObject({ ok: false })
    const short = parseCodesCsv('phone,code\n09170000001\n')
    expect(short).toMatchObject({ ok: false })
    expect(short.message).toContain('line 2')
    expect(short.message).not.toContain('09170000001')
    expect(parseCodesCsv('phone,code\n09170000001,P01,extra\n')).toMatchObject({ ok: false })
    expect(parseCodesCsv('phone,code\n')).toMatchObject({ ok: false })
    expect(parseCodesCsv('')).toMatchObject({ ok: false })
  })
})

describe('toCsv (RFC 4180)', () => {
  test('a header row, then the columns in order; null is empty; CRLF line ends', () => {
    const csv = toCsv([ROW])
    const [header, line, end] = csv.split('\r\n')
    expect(header).toBe(COLUMNS.join(','))
    expect(line).toBe(
      'companion_alert,,P02,P01,1,false,2026-11-20T08:00:01.5+00:00,2026-11-20T08:00:03+00:00,2.125,accepted,,1,2026-11-20T08:00:00+00:00,delivered,',
    )
    expect(end).toBe('')
  })

  test('quotes a value holding a comma, a quote or a line break', () => {
    const csv = toCsv([{ ...ROW, cancel_reason: 'a,"b"\nc' }])
    expect(csv.split('\r\n')[1]).toContain(',"a,""b""\nc",')
  })

  test('never writes a key outside the columns', () => {
    const csv = toCsv([{ ...ROW, phone: '+639170000001', id: '0b7c2a3e-1111-4222-8333-444455556666' }])
    expect(csv).not.toContain('639170000001')
    expect(csv).not.toContain('0b7c2a3e')
    expect(csv).not.toMatch(/phone|\bid\b/)
  })

  test('no rows is the header alone', () => {
    expect(toCsv([])).toBe(`${COLUMNS.join(',')}\r\n`)
  })
})

describe('runExtractCommand (it-16 D6)', () => {
  test('passes the codes file unchanged in shape, writes the CSV and prints counts only', async () => {
    const { code, io, repo, text } = await run(ARGS, {
      repo: fakeRepo({ answer: { unmatched: ['P09'], rows: [ROW, ROW] } }),
    })
    expect(code).toBe(EXIT.OK)
    expect(repo.calls).toEqual([
      [
        { phone: '0917 000 0001', code: 'P01' },
        { phone: '09170000002', code: 'P02' },
      ],
    ])
    expect(io.written.get('extract.csv')).toBe(toCsv([ROW, ROW]))
    expect(text).toContain('2 rows')
    expect(text).toContain('P09')
    expect(text).not.toMatch(/0917|63917|09170000002/)
  })

  test('bad arguments: usage, exit 2, nothing read or asked', async () => {
    const { code, repo, text } = await run(['--codes', 'codes.csv'])
    expect(code).toBe(EXIT.USAGE)
    expect(text).toContain('Usage:')
    expect(repo.calls).toEqual([])
  })

  test('refuses to overwrite an existing --out file before asking the database', async () => {
    const { code, io, repo, text } = await run(ARGS, { io: fakeIo({ existing: ['extract.csv'] }) })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).toContain('already exists')
    expect(repo.calls).toEqual([])
    expect(io.written.size).toBe(0)
  })

  test('an --out file that appears while the extract runs is not overwritten either', async () => {
    const io = fakeIo()
    const repo = {
      calls: [],
      async studyExtract() {
        io.written.set('extract.csv', 'someone else')
        return { unmatched: [], rows: [ROW] }
      },
    }
    const { code } = await run(ARGS, { io, repo })
    expect(code).toBe(EXIT.REFUSED)
    expect(io.written.get('extract.csv')).toBe('someone else')
  })

  test('an unreadable or malformed codes file is refused, without printing its contents', async () => {
    const missing = await run(ARGS, { io: fakeIo({ readFails: true }) })
    expect(missing.code).toBe(EXIT.REFUSED)
    const bad = await run(ARGS, { io: fakeIo({ codes: 'phone,code\n09170000001\n' }) })
    expect(bad.code).toBe(EXIT.REFUSED)
    expect(bad.text).not.toContain('09170000001')
    expect(bad.repo.calls).toEqual([])
  })

  test("the database's refusal (MDV01) is explained, exit 1, nothing written", async () => {
    const fail = Object.assign(new Error('an entry has an invalid number'), { code: 'MDV01' })
    const { code, io, text } = await run(ARGS, { repo: fakeRepo({ fail }) })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).toContain('an entry has an invalid number')
    expect(io.written.size).toBe(0)
  })

  test('any other error is reported with digit runs masked, exit 1', async () => {
    const fail = new Error('failed for +63 917 000 0001')
    const { code, text } = await run(ARGS, { repo: fakeRepo({ fail }) })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).not.toMatch(/917/)
  })
})

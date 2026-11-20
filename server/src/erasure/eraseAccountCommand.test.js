import { describe, expect, test } from 'vitest'

import { EXIT, parseEraseArgs, runEraseCommand } from './eraseAccountCommand.js'

const ADA = '0b7c2a3e-1111-4222-8333-444455556666'
const FOUND = {
  found: true,
  account_id: ADA,
  display_name: 'Ada Reyes',
  phone_masked: '0917 *** 0001',
  state: 'active',
  is_admin: false,
  live_pairings: 1,
}

function fakeRepo({ lookup = FOUND, erase = { erased: true, notified: 1 }, fail } = {}) {
  const calls = []
  return {
    calls,
    async findAccountForErasure(phone) {
      calls.push(['find', phone])
      if (fail) throw fail
      return lookup
    },
    async eraseAccountOnRequest(args) {
      calls.push(['erase', args])
      if (fail) throw fail
      return erase
    },
  }
}

async function run(argv, repoOptions) {
  const repo = fakeRepo(repoOptions)
  const lines = []
  const code = await runEraseCommand(argv, { repo, out: (line) => lines.push(line) })
  return { code, repo, text: lines.join('\n') }
}

const ERASE_ARGS = ['--phone', '09170000001', '--account', ADA, '--operator', 'J. Cruz', '--confirm', 'ERASE']

describe('parseEraseArgs (it-15 D4)', () => {
  test('a number alone is a look-up', () => {
    expect(parseEraseArgs(['--phone', '09170000001'])).toEqual({ ok: true, mode: 'lookup', phone: '09170000001' })
  })

  test('--flag=value works too', () => {
    expect(parseEraseArgs(['--phone=09170000001'])).toMatchObject({ ok: true, mode: 'lookup' })
  })

  test('all three erase flags make an erase', () => {
    expect(parseEraseArgs(ERASE_ARGS)).toEqual({
      ok: true, mode: 'erase', phone: '09170000001', account: ADA, operator: 'J. Cruz',
    })
  })

  test.each([
    [[], 'no number'],
    [['--phone'], 'a flag with no value'],
    [['--phone', '0917', '--account', ADA], 'some erase flags but not all'],
    [['--phone', '0917', '--account', ADA, '--operator', 'J', '--confirm', 'erase'], 'confirm not exactly ERASE'],
    [['--phone', '0917', '--account', 'not-an-id', '--operator', 'J', '--confirm', 'ERASE'], 'an account that is not an id'],
    [['--phone', '0917', '--force'], 'an unknown flag'],
    [['09170000001'], 'a bare value'],
    [['--phone', '0917', '--phone', '0918'], 'a repeated flag'],
  ])('refuses %j (%s)', (argv) => {
    expect(parseEraseArgs(argv).ok).toBe(false)
  })
})

describe('runEraseCommand', () => {
  test('a look-up shows who it is and erases nothing', async () => {
    const { code, repo, text } = await run(['--phone', '09170000001'])
    expect(code).toBe(EXIT.OK)
    expect(repo.calls).toEqual([['find', '09170000001']])
    expect(text).toContain('Ada Reyes')
    expect(text).toContain('0917 *** 0001')
    expect(text).toContain('active')
    expect(text).toContain(ADA)
    expect(text).toContain('--confirm ERASE')
  })

  test('the full number is never printed', async () => {
    const { text } = await run(['--phone', '09170000001'])
    expect(text).not.toContain('09170000001')
    const erased = await run(ERASE_ARGS)
    expect(erased.text).not.toContain('09170000001')
  })

  test('an unknown number', async () => {
    const { code, text } = await run(['--phone', '09170000009'], { lookup: { found: false } })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).toMatch(/no account/i)
  })

  test('an administrator is shown as not erasable', async () => {
    const { code, text } = await run(['--phone', '09170000001'], { lookup: { ...FOUND, is_admin: true } })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).toMatch(/administrator/i)
    expect(text).not.toContain('--confirm ERASE')
  })

  test('an erase passes the account, number and operator, and reports who was told', async () => {
    const { code, repo, text } = await run(ERASE_ARGS)
    expect(code).toBe(EXIT.OK)
    expect(repo.calls).toEqual([['erase', { accountId: ADA, phone: '09170000001', operator: 'J. Cruz' }]])
    expect(text).toMatch(/erased/i)
    expect(text).toMatch(/1 person/)
  })

  test.each([
    ['gone', /no longer exists/i],
    ['phone_mismatch', /number does not belong/i],
    ['admin', /administrator/i],
    ['operator_required', /operator/i],
    ['something_new', /something_new/],
  ])('refusal %s is explained and exits 1', async (reason, message) => {
    const { code, text } = await run(ERASE_ARGS, { erase: { erased: false, reason } })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).toMatch(message)
  })

  test('bad arguments print the usage, call nothing and exit 2', async () => {
    const { code, repo, text } = await run(['--phone', '0917', '--confirm', 'ERASE'])
    expect(code).toBe(EXIT.USAGE)
    expect(repo.calls).toEqual([])
    expect(text).toMatch(/usage/i)
  })

  test('an invalid number from the database exits 2', async () => {
    const fail = Object.assign(new Error('not a Philippine mobile number'), { code: 'MDV01' })
    const { code, text } = await run(['--phone', 'abc'], { fail })
    expect(code).toBe(EXIT.USAGE)
    expect(text).toMatch(/Philippine mobile number/)
  })

  test('any other database error exits 1 with its message', async () => {
    const { code, text } = await run(ERASE_ARGS, { fail: new Error('connection refused') })
    expect(code).toBe(EXIT.REFUSED)
    expect(text).toContain('connection refused')
  })
})

/**
 * The operator command that erases a participant's account at once on their request
 * (it-15 D4; paper pp. 121, 123). Run by a researcher with the deployment's credentials:
 *
 *   look up:  --phone <number>
 *   erase:    --phone <number> --account <id> --operator "<your name>" --confirm ERASE
 *
 * A look-up never erases. An erase needs all three extra flags, and --confirm must be exactly
 * ERASE, so a half-typed command does nothing. The full number is never printed. The database
 * makes every decision; this only parses, asks and explains.
 */

export const EXIT = Object.freeze({ OK: 0, REFUSED: 1, USAGE: 2 })

const FLAGS = new Set(['phone', 'account', 'operator', 'confirm'])
const ERASE_FLAGS = ['account', 'operator', 'confirm']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export const USAGE = [
  'Usage:',
  '  Look up:  npm run erase-account --prefix server -- --phone <mobile number>',
  '  Erase:    npm run erase-account --prefix server -- --phone <mobile number> --account <id> --operator "<your name>" --confirm ERASE',
  'Use this only when a participant asks for their account to be deleted.',
  'See docs/dev/participant-erasure.md.',
].join('\n')

const REFUSALS = {
  gone: 'Nothing was erased: that account no longer exists.',
  phone_mismatch: 'Nothing was erased: that number does not belong to that account. Look it up again.',
  admin: 'Nothing was erased: this is an administrator account. It cannot be erased this way.',
  operator_required: 'Nothing was erased: give your own name as --operator (1 to 80 characters).',
}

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

export function parseEraseArgs(argv) {
  const { values, error } = readPairs(argv)
  if (error) return { ok: false, message: error }
  if (!values.phone) return { ok: false, message: '--phone is required.' }

  const given = ERASE_FLAGS.filter((name) => name in values)
  if (given.length === 0) return { ok: true, mode: 'lookup', phone: values.phone }
  if (given.length < ERASE_FLAGS.length) {
    return { ok: false, message: 'To erase, give all of --account, --operator and --confirm ERASE.' }
  }
  if (values.confirm !== 'ERASE') return { ok: false, message: '--confirm must be exactly ERASE.' }
  if (!UUID.test(values.account)) return { ok: false, message: '--account must be the id the look-up showed.' }
  return { ok: true, mode: 'erase', phone: values.phone, account: values.account, operator: values.operator }
}

function describeLookup(found, out) {
  if (!found?.found) {
    out('No account has that number.')
    return EXIT.REFUSED
  }
  out('Account found:')
  out(`  Name:           ${found.display_name}`)
  out(`  Number:         ${found.phone_masked}`)
  out(`  State:          ${found.state}`)
  out(`  Live pairings:  ${found.live_pairings}`)
  out(`  Account id:     ${found.account_id}`)
  if (found.is_admin) {
    out('This is an administrator account. It cannot be erased this way.')
    return EXIT.REFUSED
  }
  out('Read the name back to the participant. To erase this account now (this cannot be undone):')
  out(
    '  npm run erase-account --prefix server -- --phone <the same number> ' +
      `--account ${found.account_id} --operator "<your name>" --confirm ERASE`,
  )
  return EXIT.OK
}

function describeErase(result, out) {
  if (result?.erased) {
    const n = Number(result.notified) || 0
    out(`Erased. The account and every record tied to it are gone.`)
    out(`${n} ${n === 1 ? 'person was' : 'people were'} told the pairing has ended.`)
    return EXIT.OK
  }
  out(REFUSALS[result?.reason] ?? `Nothing was erased: ${result?.reason ?? 'no answer'}.`)
  return EXIT.REFUSED
}

export async function runEraseCommand(argv, { repo, out }) {
  const parsed = parseEraseArgs(argv)
  if (!parsed.ok) {
    out(parsed.message)
    out(USAGE)
    return EXIT.USAGE
  }
  try {
    if (parsed.mode === 'lookup') {
      return describeLookup(await repo.findAccountForErasure(parsed.phone), out)
    }
    const result = await repo.eraseAccountOnRequest({
      accountId: parsed.account,
      phone: parsed.phone,
      operator: parsed.operator,
    })
    return describeErase(result, out)
  } catch (error) {
    if (error?.code === 'MDV01') {
      out('That is not a Philippine mobile number.')
      return EXIT.USAGE
    }
    out(`Nothing was erased: ${error?.message ?? error}`)
    return EXIT.REFUSED
  }
}

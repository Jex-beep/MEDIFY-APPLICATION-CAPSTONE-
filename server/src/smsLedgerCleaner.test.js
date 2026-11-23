import { describe, expect, test, vi } from 'vitest'

import { LEDGER_BATCH, MAX_LEDGER_BATCHES, createSmsLedgerCleaner } from './smsLedgerCleaner.js'
import { silentLogger } from './test/fakes.js'

const NOW = new Date('2027-03-01T02:00:00.000Z')

function cleanerWith(answers) {
  const purgeOldSmsMessages = vi.fn()
  for (const answer of answers) {
    if (answer instanceof Error) purgeOldSmsMessages.mockRejectedValueOnce(answer)
    else purgeOldSmsMessages.mockResolvedValueOnce(answer)
  }
  const logger = { ...silentLogger, info: vi.fn(), error: vi.fn() }
  return { cleaner: createSmsLedgerCleaner({ repo: { purgeOldSmsMessages }, logger }), purgeOldSmsMessages, logger }
}

describe('the text-message record clean-up (it-16 D4)', () => {
  test('one short batch: the count, and the run time and batch size are passed', async () => {
    const { cleaner, purgeOldSmsMessages } = cleanerWith([12])
    expect(await cleaner.run(NOW)).toEqual({ deleted: 12, failed: 0 })
    expect(purgeOldSmsMessages).toHaveBeenCalledExactlyOnceWith(NOW, LEDGER_BATCH)
  })

  test('full batches continue, up to the cap, so one run stays short', async () => {
    const full = Array.from({ length: MAX_LEDGER_BATCHES + 2 }, () => LEDGER_BATCH)
    const { cleaner, purgeOldSmsMessages } = cleanerWith(full)
    expect(await cleaner.run(NOW)).toEqual({ deleted: LEDGER_BATCH * MAX_LEDGER_BATCHES, failed: 0 })
    expect(purgeOldSmsMessages).toHaveBeenCalledTimes(MAX_LEDGER_BATCHES)
  })

  test('a full batch then a short one stops after the short one', async () => {
    const { cleaner, purgeOldSmsMessages } = cleanerWith([LEDGER_BATCH, 3])
    expect(await cleaner.run(NOW)).toEqual({ deleted: LEDGER_BATCH + 3, failed: 0 })
    expect(purgeOldSmsMessages).toHaveBeenCalledTimes(2)
  })

  test('a database failure is counted and logged, never thrown, and keeps what was deleted', async () => {
    const { cleaner, logger } = cleanerWith([LEDGER_BATCH, new Error('down')])
    expect(await cleaner.run(NOW)).toEqual({ deleted: LEDGER_BATCH, failed: 1 })
    expect(logger.error).toHaveBeenCalledOnce()
  })

  test('an answer that is not a count is treated as nothing deleted', async () => {
    const { cleaner } = cleanerWith([null])
    expect(await cleaner.run(NOW)).toEqual({ deleted: 0, failed: 0 })
  })

  test('logs a count only when something was deleted', async () => {
    const quiet = cleanerWith([0])
    await quiet.cleaner.run(NOW)
    expect(quiet.logger.info).not.toHaveBeenCalled()
    const busy = cleanerWith([5])
    await busy.cleaner.run(NOW)
    expect(busy.logger.info).toHaveBeenCalledWith('[sms-ledger] deleted 5 finished text records')
  })
})

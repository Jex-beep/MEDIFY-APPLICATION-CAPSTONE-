/**
 * The system's time-dependent constants.
 *
 * NFR-31 requires that the grace-period lengths, the escalation interval and
 * the guard-interval rule exist in exactly one place. That place is the
 * `system_timing` row in the database (see docs/decisions.md, D-03), because
 * the duplicate-entry guard is enforced in SQL and the web client has to
 * display the window boundaries — a constant held only here would have had to
 * be repeated in both.
 *
 * This module is the server's view of that row: it loads it once at boot,
 * caches it, and exposes it to the evaluator. The defaults below are a fallback
 * for the case where the row cannot be read, and are the values confirmed with
 * health workers during requirements gathering.
 */

/** Values confirmed with RHU Sto. Domingo health workers (FR-20, FR-31, FR-33). */
export const DEFAULT_TIMING = Object.freeze({
  graceHighMinutes: 15,
  graceMediumMinutes: 30,
  graceLowMinutes: 60,
  escalationMinutes: 60,
  guardCapMinutes: 120,
  scheduleHorizonDays: 14,
  // Refill warnings wait for a civil hour; dose prompts never do.
  lowStockFromHour: 8,
  lowStockToHour: 20,
})

/**
 * Maps a `system_timing` row onto the shape the evaluator uses.
 *
 * Any column missing from the row falls back to its default rather than
 * becoming undefined, so a partial read can never silently produce a grace
 * period of NaN — which would make every dose either instantly late or never
 * late, both of which are worse than a wrong-but-sane number.
 */
export function fromRow(row) {
  if (!row || typeof row !== 'object') {
    return { ...DEFAULT_TIMING }
  }

  return {
    graceHighMinutes: positiveOr(row.grace_high_minutes, DEFAULT_TIMING.graceHighMinutes),
    graceMediumMinutes: positiveOr(row.grace_medium_minutes, DEFAULT_TIMING.graceMediumMinutes),
    graceLowMinutes: positiveOr(row.grace_low_minutes, DEFAULT_TIMING.graceLowMinutes),
    escalationMinutes: positiveOr(row.escalation_minutes, DEFAULT_TIMING.escalationMinutes),
    guardCapMinutes: positiveOr(row.guard_cap_minutes, DEFAULT_TIMING.guardCapMinutes),
    scheduleHorizonDays: positiveOr(
      row.schedule_horizon_days,
      DEFAULT_TIMING.scheduleHorizonDays,
    ),
    // Hours may legitimately be zero, so positiveOr would reject midnight.
    lowStockFromHour: hourOr(row.low_stock_from_hour, DEFAULT_TIMING.lowStockFromHour),
    lowStockToHour: hourOr(row.low_stock_to_hour, DEFAULT_TIMING.lowStockToHour),
  }
}

function hourOr(value, fallback) {
  const number = Number(value)
  return Number.isInteger(number) && number >= 0 && number <= 23 ? number : fallback
}

function positiveOr(value, fallback) {
  const number = Number(value)
  return Number.isFinite(number) && number > 0 ? number : fallback
}

/**
 * Creates the loader the scheduler uses.
 *
 * `readRow` is injected rather than imported so that the timing source can be
 * exercised without a database, and so this module never reaches for a client
 * of its own.
 */
export function createTimingLoader(readRow, { onError } = {}) {
  let cached = null

  return {
    /** Reads once, then serves the cached value for the process's lifetime. */
    async load() {
      if (cached) return cached

      try {
        cached = fromRow(await readRow())
      } catch (error) {
        // A timing read that fails must not stop grace evaluation: an alert
        // sent on default values is far better than no alert at all.
        onError?.(error)
        cached = { ...DEFAULT_TIMING }
      }

      return cached
    },

    /** Drops the cache, so a value changed in the database is picked up. */
    reset() {
      cached = null
    },
  }
}

/**
 * Grace-period arithmetic.
 *
 * Every function here is pure: it takes a dose, the timing configuration and
 * the current instant, and returns an answer. Nothing reads the clock, touches
 * the database or sends anything. That is deliberate — this is the module the
 * system's safety claim rests on, and a function that cannot be called twice
 * with the same arguments and checked against the same answer cannot be
 * trusted with it.
 *
 * The duplicate-entry guard is *not* implemented here. It is enforced in the
 * database (docs/decisions.md, D-04) so that the web client, the mobile client
 * and an offline confirmation replayed later all reach the same verdict.
 *
 * A dose passed to these functions is the shape the scheduler reads from
 * `dose_events`, in camelCase:
 *
 *   { id, status, scheduledFor, windowEndsAt, priority }
 */

const MINUTE_MS = 60_000

/** Statuses that take a dose out of consideration entirely. */
const RESOLVED = new Set(['confirmed', 'skipped'])

function toDate(value) {
  return value instanceof Date ? value : new Date(value)
}

/**
 * How long after a dose falls due before its companion is told (FR-31).
 *
 * A higher priority produces a shorter window and therefore a faster alert.
 */
export function gracePeriodMinutes(priority, timing) {
  switch (priority) {
    case 'high':
      return timing.graceHighMinutes
    case 'low':
      return timing.graceLowMinutes
    case 'medium':
      return timing.graceMediumMinutes
    default:
      // An unrecognised priority is treated as medium rather than skipped.
      // Dropping the dose would mean no alert at all, which is the one outcome
      // the companion arrangement exists to prevent.
      return timing.graceMediumMinutes
  }
}

/**
 * The instant from which the grace period runs.
 *
 * For a dose scheduled within a time window this is the *end* of the window,
 * not its opening: a dose given as "morning" is not late until the morning is
 * over (FR-10, scope).
 */
export function graceStartsAt(dose) {
  return toDate(dose.windowEndsAt ?? dose.scheduledFor)
}

/** The moment an unconfirmed dose becomes reportable to the companion. */
export function graceDeadline(dose, timing) {
  const start = graceStartsAt(dose)
  return new Date(start.getTime() + gracePeriodMinutes(dose.priority, timing) * MINUTE_MS)
}

/** The moment a still-unconfirmed dose earns its second and final alert (FR-33). */
export function escalationDeadline(dose, timing) {
  return new Date(
    graceDeadline(dose, timing).getTime() + timing.escalationMinutes * MINUTE_MS,
  )
}

/** A dose the user has already confirmed or deliberately skipped (FR-18, FR-29). */
export function isResolved(dose) {
  return RESOLVED.has(dose.status)
}

/** Whether the scheduled time has arrived. */
export function isDue(dose, now) {
  return toDate(dose.scheduledFor).getTime() <= toDate(now).getTime()
}

/** Whether the user may still confirm without the companion being told. */
export function isWithinGracePeriod(dose, timing, now) {
  return toDate(now).getTime() < graceDeadline(dose, timing).getTime()
}

/**
 * Whether a due-dose prompt is owed to the primary user (FR-27, FR-29).
 *
 * No prompt is issued for a dose the user has already dealt with, and none is
 * issued twice — `alreadyPrompted` is the dispatch record, which is what makes
 * a scheduler that fires every minute safe to run.
 */
export function needsPrompt(dose, now, alreadyPrompted = false) {
  if (isResolved(dose) || alreadyPrompted) return false
  return isDue(dose, now)
}

/**
 * Which companion alert stage, if any, is owed for this dose right now.
 *
 * Returns 0 when nothing is owed, 1 for the alert at the end of the grace
 * period (FR-32), and 2 for the single escalation an hour later (FR-33).
 * Alerting stops at two stages: health workers advised that repeated
 * notification would prompt the user to uninstall the application.
 *
 * `stagesAlreadySent` is the count from the `alerts` table, whose unique
 * constraint on (dose_event_id, stage) is the second line of defence against
 * a duplicate dispatch.
 */
export function alertStageDue(dose, timing, now, stagesAlreadySent = 0) {
  if (isResolved(dose)) return 0
  if (stagesAlreadySent >= 2) return 0

  const currentTime = toDate(now).getTime()

  if (stagesAlreadySent === 0) {
    return currentTime >= graceDeadline(dose, timing).getTime() ? 1 : 0
  }

  return currentTime >= escalationDeadline(dose, timing).getTime() ? 2 : 0
}

/**
 * Whether the alert must be marked unverified (NFR-15).
 *
 * Where the primary user's device has not synchronised within the grace
 * period, a confirmation recorded offline may not yet have reached the server.
 * The companion is therefore told the dose could not be *verified*, rather than
 * that it was definitely missed — a distinction that matters, because the
 * alternative is telling someone their relative missed a dose they took.
 */
export function isUnverified(dose, timing, lastSyncedAt) {
  if (!lastSyncedAt) return true
  return toDate(lastSyncedAt).getTime() < graceStartsAt(dose).getTime()
}

/**
 * Builds the companion alert payload (FR-34, NFR-18).
 *
 * Withholding is the default state. The dosage and the priority level are
 * never included, whatever the settings say; the medication name appears only
 * where the primary user has enabled disclosure for that specific medication.
 * This function is the single place that decision is applied, so there is one
 * place to audit it.
 */
export function buildAlertPayload({
  primaryUserDisplayName,
  medicationName,
  discloseMedicationName,
  unverified,
}) {
  const subject = primaryUserDisplayName ?? 'Someone you look out for'
  const named = discloseMedicationName === true && Boolean(medicationName)

  const what = named ? `their ${medicationName} dose` : 'a scheduled dose'
  const body = unverified
    ? `Medify could not verify that ${subject} has taken ${what}.`
    : `${subject} has not confirmed ${what}.`

  return {
    title: 'Medify',
    body: `${body} You may want to check in.`,
    data: {
      kind: 'companion_alert',
      unverified: Boolean(unverified),
      // Present only when the user has chosen to disclose it. Dosage and
      // priority have no representation here at all, by construction.
      ...(named ? { medicationName } : {}),
    },
  }
}

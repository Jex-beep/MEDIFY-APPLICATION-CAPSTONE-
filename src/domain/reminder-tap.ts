import { REMINDER_KIND } from './reminders';

/**
 * Notification tap → the exact dose (it-10 D9, FR-28). A tap is only ever a route to the
 * confirmation control. Its payload is untrusted: it is validated, and it opens a dose only for
 * the account it was scheduled for. A tap while signed out is dropped, never kept for whoever
 * signs in next.
 */

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface ReminderTap {
  data: unknown;
  /** A plain tap on the notification, not an action button. */
  isDefaultAction: boolean;
}

export interface TapAuth {
  status: 'loading' | 'signedOut' | 'signedIn' | 'unavailable';
  profileId: string | null;
  isAdmin: boolean;
  needsWelcome: boolean;
}

export type TapDecision =
  | { kind: 'wait' }
  | { kind: 'ignore' }
  | { kind: 'open'; doseId: string; ownerId: string };

const IGNORE: TapDecision = { kind: 'ignore' };

/** The dose and account a due-dose notification points at, or null for anything else. */
export function parseReminderData(data: unknown): { doseId: string; ownerId: string } | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const { kind, doseId, ownerId } = data as Record<string, unknown>;
  if (kind !== REMINDER_KIND || typeof doseId !== 'string' || typeof ownerId !== 'string') return null;
  return UUID.test(doseId) && UUID.test(ownerId) ? { doseId, ownerId } : null;
}

export function tapDecision(tap: ReminderTap, auth: TapAuth): TapDecision {
  const target = tap.isDefaultAction ? parseReminderData(tap.data) : null;
  if (!target) return IGNORE;
  if (auth.status === 'loading') return { kind: 'wait' };
  if (auth.status !== 'signedIn' || auth.isAdmin || auth.needsWelcome) return IGNORE;
  return auth.profileId === target.ownerId ? { kind: 'open', ...target } : IGNORE;
}

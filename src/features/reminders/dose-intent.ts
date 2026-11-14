import { useSyncExternalStore } from 'react';

import type { DoseView } from '@/data/types';
import { REMINDER_COPY } from '@/domain/reminder-copy';
import { canConfirmLate, lateWaitText } from '@/features/today/dose-copy';

/**
 * "Open this dose" after a reminder was tapped (it-10 D9, FR-28). A small module store, in
 * memory only: Today takes the intent once its doses are loaded. It names one dose of one
 * account, is dropped for anyone else, and expires, so a dialog can never appear long after
 * the tap. Taking it only ever opens the confirmation control; nothing is recorded here.
 */

export const DOSE_INTENT_TTL_MS = 60_000;

export interface DoseIntent {
  doseId: string;
  ownerId: string;
  /** Epoch milliseconds of the tap. */
  createdAt: number;
}

export type DoseIntentOutcome =
  | { kind: 'confirm'; dose: DoseView }
  | { kind: 'confirmLate'; dose: DoseView }
  | { kind: 'notice'; message: string };

let intent: DoseIntent | null = null;
const listeners = new Set<() => void>();

function set(next: DoseIntent | null): void {
  if (next === intent) return;
  intent = next;
  listeners.forEach((listener) => listener());
}

export function subscribeDoseIntent(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getDoseIntent(): DoseIntent | null {
  return intent;
}

/** A validated tap (see tapDecision). A newer tap replaces an older one. */
export function setDoseIntent(target: { doseId: string; ownerId: string }, now: Date): void {
  set({ ...target, createdAt: now.getTime() });
}

export function clearDoseIntent(): void {
  set(null);
}

/**
 * The dose to open for `ownerId`, at most once. The intent is always removed: one meant for
 * another account, or an old one, is dropped and returns null.
 */
export function takeDoseIntent(ownerId: string, now: Date): string | null {
  const current = intent;
  if (!current) return null;
  set(null);
  const isFresh = now.getTime() - current.createdAt < DOSE_INTENT_TTL_MS;
  return current.ownerId === ownerId && isFresh ? current.doseId : null;
}

/** Re-renders when an intent arrives; take it with `takeDoseIntent`. */
export function useDoseIntent(): DoseIntent | null {
  return useSyncExternalStore(subscribeDoseIntent, getDoseIntent, getDoseIntent);
}

function notice(message: string): DoseIntentOutcome {
  return { kind: 'notice', message };
}

/**
 * What Today does with the tapped dose, from its server-decided state. Only a dose that can be
 * confirmed right now opens a dialog, and the person still has to press Confirm there.
 */
export function doseIntentOutcome(dose: DoseView | undefined, now: Date): DoseIntentOutcome {
  if (!dose) return notice(REMINDER_COPY.tapGone);
  if (!dose.medication.isActive) return notice(REMINDER_COPY.tapClosed);
  switch (dose.state) {
    case 'due':
      return { kind: 'confirm', dose };
    case 'notConfirmed':
      if (canConfirmLate(dose, now)) return { kind: 'confirmLate', dose };
      return notice(lateWaitText(dose, now) ? REMINDER_COPY.tapNotOpen : REMINDER_COPY.tapClosed);
    case 'confirmed':
    case 'loggedRecently':
    case 'confirmedLate':
      return notice(REMINDER_COPY.tapAlreadyLogged);
    case 'skipped':
      return notice(REMINDER_COPY.tapSkipped);
    case 'notYetOpen':
    case 'guardBlocked':
      return notice(REMINDER_COPY.tapNotOpen);
  }
}

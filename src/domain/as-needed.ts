import type { AsNeededDay, AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';

const MINUTE_MS = 60_000;

/**
 * Whether the last intake is inside the "recorded recently" window (it-9 D2). The same edge
 * as the server: recent at 59 minutes, not at 60. Display only; the server decides.
 */
export function isRecent(lastTakenAt: Date | null, now: Date, recentMinutes: number): boolean {
  if (!lastTakenAt || recentMinutes <= 0) return false;
  return lastTakenAt.getTime() > now.getTime() - recentMinutes * MINUTE_MS;
}

/** Whole minutes from `at` to `now`, never negative (the device clock may run behind). */
export function minutesAgo(at: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - at.getTime()) / MINUTE_MS));
}

/** The intake Undo applies to: the newest of today, while its Undo is open (FR-21a). */
export function undoableIntake(medicine: AsNeededMedicine, now: Date): AsNeededIntake | null {
  const newest = medicine.todayIntakes[0];
  return newest && newest.undoUntil.getTime() > now.getTime() ? newest : null;
}

/** The earliest future moment at which an Undo row disappears, or null. */
export function nextAsNeededBoundary(day: AsNeededDay, now: Date): Date | null {
  const times = day.medicines
    .map((medicine) => undoableIntake(medicine, now)?.undoUntil.getTime())
    .filter((time): time is number => time !== undefined);
  return times.length > 0 ? new Date(Math.min(...times)) : null;
}

/** "Send a new code" waits this long after each SMS (plan D13). */
export const RESEND_SECONDS = 60;

/** Whole seconds left before a new code may be sent, never below 0. */
export function secondsLeft(sentAt: number, now: number, total: number = RESEND_SECONDS): number {
  const elapsed = Math.floor((now - sentAt) / 1000);
  return Math.max(0, total - Math.max(0, elapsed));
}

/** "0:42". */
export function countdownLabel(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}

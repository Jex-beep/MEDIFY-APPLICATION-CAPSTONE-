import { useEffect, useEffectEvent, useRef } from 'react';

import type { DayDoses, DoseView } from '@/data/types';
import { doseIntentOutcome, takeDoseIntent, useDoseIntent } from '@/features/reminders/dose-intent';

export interface DoseIntentHandlers {
  /** Open the ordinary confirmation dialog for this dose. Nothing is recorded here. */
  onOpen(kind: 'confirm' | 'confirmLate', dose: DoseView): void;
  /** The tapped dose cannot be confirmed now; say why. */
  onNotice(message: string): void;
  /** Today's doses were loaded before the tap: load them again. */
  onReload(): void;
}

/**
 * A tapped reminder opens its dose on Today (it-10 D9, FR-28). The intent is taken once, in an
 * effect, for the signed-in account only; an intent for anyone else is dropped. This only ever
 * opens the dialog: the person still has to press Confirm.
 *
 * The answer always comes from doses loaded AFTER the tap. Today may have been loaded hours
 * ago (the app was in the background when the reminder fired), when the dose was still "not
 * open yet" or belonged to another day; that stale state must never answer the tap. One reload
 * is asked for per tap; an intent that never gets a fresh load expires unanswered.
 */
export function useDoseIntentDialog(day: DayDoses | null, now: Date, handlers: DoseIntentHandlers): void {
  const intent = useDoseIntent();
  /** The tap (by its time) a reload was already asked for. */
  const reloadedFor = useRef<number | null>(null);

  const apply = useEffectEvent((loaded: DayDoses, tappedAt: number) => {
    if (now.getTime() < tappedAt) {
      if (reloadedFor.current !== tappedAt) {
        reloadedFor.current = tappedAt;
        handlers.onReload();
      }
      return;
    }
    const doseId = takeDoseIntent(loaded.profile.id, now);
    if (!doseId) return;
    const outcome = doseIntentOutcome(
      loaded.doses.find((d) => d.id === doseId),
      now,
    );
    if (outcome.kind === 'notice') handlers.onNotice(outcome.message);
    else handlers.onOpen(outcome.kind, outcome.dose);
  });

  useEffect(() => {
    if (intent && day) apply(day, intent.createdAt);
  }, [intent, day, now]);
}

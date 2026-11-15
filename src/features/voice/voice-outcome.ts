import type { DoseView } from '@/data/types';
import { VOICE_COPY } from '@/domain/voice-copy';
import { matchSpokenMedicine, type SpokenMedicine } from '@/domain/voice-match';
import { doseIntentOutcome } from '@/features/reminders/dose-intent';

/**
 * What Today does with something the person said (it-12 D11; FR-45, FR-46).
 *
 * There are only two answers: open the ordinary confirmation prompt for exactly one dose, or
 * show a notice. There is no answer that records, skips or undoes anything, so a misheard word
 * can never change the dose record: the person still has to press the button on screen.
 *
 * Which doses may be opened is decided by the same rule a tapped reminder uses
 * (doseIntentOutcome), from the dose's server-decided state: only a dose that can be confirmed
 * right now. If more than one dose of the medicine can be, voice does not choose between them.
 */
export type VoiceOutcome =
  | { kind: 'confirm'; dose: DoseView }
  | { kind: 'confirmLate'; dose: DoseView }
  | { kind: 'notice'; message: string };

type Openable = Exclude<VoiceOutcome, { kind: 'notice' }>;

/** Today's medicines that are still being taken, once each. */
function spokenMedicines(doses: readonly DoseView[]): SpokenMedicine[] {
  const byId = new Map<string, SpokenMedicine>();
  for (const dose of doses) {
    if (dose.medication.isActive && !dose.medication.isAsNeeded) {
      byId.set(dose.medication.id, { id: dose.medication.id, name: dose.medication.name });
    }
  }
  return [...byId.values()];
}

export function voiceOutcome(alternatives: readonly string[], doses: readonly DoseView[], now: Date): VoiceOutcome {
  const match = matchSpokenMedicine(alternatives, spokenMedicines(doses));
  if (match.kind === 'none') return { kind: 'notice', message: VOICE_COPY.notHeard };
  if (match.kind === 'ambiguous') return { kind: 'notice', message: VOICE_COPY.ambiguous(match.names) };

  const openable = doses
    .filter((dose) => dose.medication.id === match.medicationId)
    .map((dose) => doseIntentOutcome(dose, now))
    .filter((outcome): outcome is Openable => outcome.kind !== 'notice');

  if (openable.length === 1) return openable[0];
  return {
    kind: 'notice',
    message: openable.length === 0 ? VOICE_COPY.nothingOpen(match.name) : VOICE_COPY.severalOpen(match.name),
  };
}

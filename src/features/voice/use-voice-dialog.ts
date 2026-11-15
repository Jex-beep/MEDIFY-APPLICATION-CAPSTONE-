import { useEffect, useRef } from 'react';

import type { DayDoses, DoseView } from '@/data/types';
import { useAuth } from '@/features/auth/use-auth';

import { useVoice, type VoiceState } from './use-voice';
import { voiceOutcome } from './voice-outcome';

export interface VoiceDialogHandlers {
  /** Open the ordinary confirmation dialog for this dose. Nothing is recorded here. */
  onOpen(kind: 'confirm' | 'confirmLate', dose: DoseView): void;
  /** Nothing to open, or listening went wrong: say why. */
  onNotice(message: string): void;
}

export interface VoiceDialog {
  /** Show the voice bar: the browser can listen, the account is active and the day is loaded. */
  isAvailable: boolean;
  state: VoiceState;
  start(): void;
  stop(): void;
}

/**
 * Voice on Today (it-12 D11, D12; FR-45, FR-46). What was heard goes through voiceOutcome, which
 * can only open one dose's confirmation dialog or give a notice. This file never records, skips
 * or undoes a dose: the dialog's own button stays the only way to record one.
 */
export function useVoiceDialog(day: DayDoses | null, now: Date, handlers: VoiceDialogHandlers): VoiceDialog {
  const auth = useAuth();
  const latest = useRef({ day, now, handlers });

  useEffect(() => {
    latest.current = { day, now, handlers };
  });

  const voice = useVoice({
    onHeard: (alternatives) => {
      const current = latest.current;
      if (!current.day) return;
      const outcome = voiceOutcome(alternatives, current.day.doses, current.now);
      if (outcome.kind === 'notice') current.handlers.onNotice(outcome.message);
      else current.handlers.onOpen(outcome.kind, outcome.dose);
    },
    onNotice: (message) => latest.current.handlers.onNotice(message),
  });

  const isAvailable = voice.isSupported && auth.profile?.state === 'active' && day !== null;
  const { state, stop } = voice;

  // The bar went away while listening (the account changed state): stop listening too.
  useEffect(() => {
    if (!isAvailable && state === 'listening') stop();
  }, [isAvailable, state, stop]);

  return { isAvailable, state: voice.state, start: voice.start, stop: voice.stop };
}

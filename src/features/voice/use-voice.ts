import { useEffect, useRef, useState } from 'react';

import { VOICE_COPY } from '@/domain/voice-copy';
import { createRecognizer, type Recognizer, type RecognizerErrorKind } from '@/lib/voice/recognizer';

/** Listening stops by itself after this long (it-12 D12). */
export const LISTEN_TIMEOUT_MS = 10_000;
/** Philippine English: medicine names are read as English words. */
export const VOICE_LANG = 'en-PH';

export type VoiceState = 'idle' | 'listening';

export interface VoiceHandlers {
  /** The readings of one phrase, most likely first. What they mean is decided elsewhere. */
  onHeard(alternatives: string[]): void;
  /** Something went wrong or nothing was heard: say so. */
  onNotice(message: string): void;
}

export interface UseVoiceResult {
  state: VoiceState;
  isSupported: boolean;
  start(): void;
  stop(): void;
}

const ERROR_NOTICE: Readonly<Record<RecognizerErrorKind, string>> = {
  noSpeech: VOICE_COPY.noSpeech,
  blocked: VOICE_COPY.micBlocked,
  failed: VOICE_COPY.failed,
};

/**
 * Listening for one phrase (it-12 D12; FR-45). Starts only when start() is called (a button
 * press), and ends at the first result, on stop(), after LISTEN_TIMEOUT_MS or on unmount. It
 * knows nothing about doses: it hands the words to onHeard and records nothing.
 *
 * Every listening session has a number; anything a finished session still reports (a late
 * result, its end event) is ignored.
 */
export function useVoice(handlers: VoiceHandlers, recognizer?: Recognizer): UseVoiceResult {
  const [engine] = useState(() => recognizer ?? createRecognizer());
  const [state, setState] = useState<VoiceState>('idle');
  const session = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef(handlers);

  useEffect(() => {
    latest.current = handlers;
  });

  const clearTimer = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };

  /** Ends the current session; true if `id` was still the current one. */
  const finish = (id: number): boolean => {
    if (id !== session.current) return false;
    session.current += 1;
    clearTimer();
    setState('idle');
    return true;
  };

  const start = () => {
    if (!engine.isSupported || state === 'listening') return;
    session.current += 1;
    const id = session.current;
    setState('listening');
    timer.current = setTimeout(() => {
      if (!finish(id)) return;
      engine.stop();
      latest.current.onNotice(VOICE_COPY.noSpeech);
    }, LISTEN_TIMEOUT_MS);
    engine.start({
      lang: VOICE_LANG,
      onResult: (alternatives) => {
        if (finish(id)) latest.current.onHeard(alternatives);
      },
      onError: (kind) => {
        if (finish(id)) latest.current.onNotice(ERROR_NOTICE[kind]);
      },
      onEnd: () => {
        finish(id);
      },
    });
  };

  const stop = () => {
    if (state !== 'listening') return;
    finish(session.current);
    engine.stop();
  };

  useEffect(
    () => () => {
      session.current += 1;
      if (timer.current !== null) clearTimeout(timer.current);
      engine.stop();
    },
    [engine],
  );

  return { state, isSupported: engine.isSupported, start, stop };
}

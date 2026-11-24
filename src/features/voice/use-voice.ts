import { useEffect, useRef, useState } from 'react';

import { VOICE_COPY } from '@/domain/voice-copy';
import { createRecognizer, type Recognizer, type RecognizerErrorKind } from '@/lib/voice/recognizer';

import { voiceMicBlockedText } from './voice-platform-copy';

/** Listening stops by itself this long after it began (it-12 D12; counted from onStart, it-18 D3). */
export const LISTEN_TIMEOUT_MS = 10_000;
/**
 * Longest wait from the press until listening begins: covers the phone's microphone prompt
 * (it-18 D3). Past it, the session is given up with the "problem" notice.
 */
export const START_TIMEOUT_MS = 30_000;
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

/** The notice for each error; "blocked" says where to allow the microphone on this platform (it-18 D6). */
function errorNotice(kind: RecognizerErrorKind): string {
  switch (kind) {
    case 'noSpeech':
      return VOICE_COPY.noSpeech;
    case 'blocked':
      return voiceMicBlockedText();
    case 'unavailable':
      return VOICE_COPY.unavailable;
    case 'failed':
      return VOICE_COPY.failed;
  }
}

/**
 * Listening for one phrase (it-12 D12; FR-45). Starts only when start() is called (a button
 * press), and ends at the first result, on stop(), LISTEN_TIMEOUT_MS after listening began,
 * START_TIMEOUT_MS after the press if it never began, or on unmount. It knows nothing about
 * doses: it hands the words to onHeard and records nothing.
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

  /** Ends session `id` after `ms` with `notice`, unless it has ended by then. */
  const expireAfter = (id: number, ms: number, notice: string) => {
    clearTimer();
    timer.current = setTimeout(() => {
      if (!finish(id)) return;
      engine.stop();
      latest.current.onNotice(notice);
    }, ms);
  };

  const start = () => {
    if (!engine.isSupported || state === 'listening') return;
    session.current += 1;
    const id = session.current;
    setState('listening');
    expireAfter(id, START_TIMEOUT_MS, VOICE_COPY.failed);
    engine.start({
      lang: VOICE_LANG,
      onStart: () => {
        if (id === session.current) expireAfter(id, LISTEN_TIMEOUT_MS, VOICE_COPY.noSpeech);
      },
      onResult: (alternatives) => {
        if (finish(id)) latest.current.onHeard(alternatives);
      },
      onError: (kind) => {
        if (finish(id)) latest.current.onNotice(errorNotice(kind));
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

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { RecordRepository } from '@/data/repository';
import { ReadError } from '@/data/supabase/read-error';

export type ReadState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  | { status: 'error'; message: string }
  | { status: 'accessLost'; message: string };

export const RECORD_LOAD_ERROR = 'We could not reach Medify. Check your internet connection and try again.';

const LOADING = { status: 'loading' } as const;

/** The state for a failed read: lost access is its own state, everything else an error. */
export function failedState(error: unknown): ReadState<never> {
  if (error instanceof ReadError) {
    return error.kind === 'accessLost'
      ? { status: 'accessLost', message: error.message }
      : { status: 'error', message: error.message };
  }
  return { status: 'error', message: RECORD_LOAD_ERROR };
}

/**
 * One Record read (it-6 D6): loads when `key` changes, again on every repository signal (a
 * dose confirmed anywhere) and on focus. Only the newest request may set state; a result is
 * kept with the key it was read for, so a new key shows loading until its own answer arrives,
 * while a reload of the same key keeps the old numbers on screen. `load` null means "not yet".
 */
export function useRecordRead<T>(repo: RecordRepository, key: string, load: (() => Promise<T>) | null) {
  const [stored, setStored] = useState<{ key: string; state: ReadState<T> } | null>(null);
  const latest = useRef(0);
  const current = useRef({ key, load });
  useEffect(() => {
    current.current = { key, load };
  });

  const run = useCallback(async () => {
    const { key: forKey, load: read } = current.current;
    if (!read) return;
    const request = ++latest.current;
    try {
      const data = await read();
      if (request === latest.current) setStored({ key: forKey, state: { status: 'ready', data } });
    } catch (error) {
      if (request === latest.current) setStored({ key: forKey, state: failedState(error) });
    }
  }, []);

  useEffect(() => {
    void run();
    const unsubscribe = repo.subscribe(() => void run());
    return () => {
      latest.current += 1;
      unsubscribe();
    };
  }, [repo, key, run]);

  // The first focus comes with the mount, which has already loaded.
  const hasFocused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (hasFocused.current) void run();
      hasFocused.current = true;
    }, [run]),
  );

  const state: ReadState<T> = stored && stored.key === key ? stored.state : LOADING;
  return { state, reload: () => void run() };
}

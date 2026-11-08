import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { repositories } from '@/data';
import type { Medicine, MedicineErrorCode, Result } from '@/data/types';

const LOAD_ERROR = 'We could not load your medicines. Check your connection and try again.';

export type MedicinesStatus = 'loading' | 'error' | 'ready';

interface LoadState {
  status: MedicinesStatus;
  medicines: Medicine[];
  now: Date;
  errorMessage: string | null;
}

type MedicineResult = Result<Medicine, MedicineErrorCode>;

export interface UseMedicinesResult extends LoadState {
  pendingId: string | null;
  stop(id: string): Promise<MedicineResult>;
  start(id: string): Promise<MedicineResult>;
  retry(): void;
}

/** Loads the medicine list, keeps it fresh, and wraps Stop / Start again. */
export function useMedicines(): UseMedicinesResult {
  const { medicines: repo, clock } = repositories;
  const [state, setState] = useState<LoadState>(() => ({
    status: 'loading',
    medicines: [],
    now: clock.now(),
    errorMessage: null,
  }));
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isStale = false;
    const load = async () => {
      try {
        const medicines = await repo.list();
        if (!isStale) setState({ status: 'ready', medicines, now: clock.now(), errorMessage: null });
      } catch {
        if (!isStale) {
          setState((prev) => ({ ...prev, status: 'error', errorMessage: LOAD_ERROR }));
        }
      }
    };
    load();
    const unsubscribe = repo.subscribe(load);
    return () => {
      isStale = true;
      unsubscribe();
    };
  }, [repo, clock, attempt]);

  const run = async (
    id: string,
    action: () => Promise<MedicineResult>,
    announce: (medicine: Medicine) => string,
  ): Promise<MedicineResult> => {
    setPendingId(id);
    try {
      const result = await action();
      if (result.ok) AccessibilityInfo.announceForAccessibility(announce(result.data));
      return result;
    } finally {
      setPendingId(null);
    }
  };

  return {
    ...state,
    pendingId,
    stop: (id) => run(id, () => repo.stop(id), (m) => `${m.name} is stopped.`),
    start: (id) => run(id, () => repo.start(id), (m) => `${m.name} is back on your schedule.`),
    retry: () => {
      setState((prev) => ({ ...prev, status: 'loading', errorMessage: null }));
      setAttempt((n) => n + 1);
    },
  };
}

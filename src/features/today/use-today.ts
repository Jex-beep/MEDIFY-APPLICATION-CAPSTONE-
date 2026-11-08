import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { repositories } from '@/data';
import type { DayDoses, DoseView, Result } from '@/data/types';
import { formatTime } from '@/lib/format';

const REFRESH_MS = 30_000;
const LOAD_ERROR = 'We could not load today’s doses. Check your connection and try again.';

export type TodayStatus = 'loading' | 'error' | 'ready';

interface LoadState {
  status: TodayStatus;
  day: DayDoses | null;
  now: Date;
  errorMessage: string | null;
}

export interface UseTodayResult extends LoadState {
  pendingId: string | null;
  confirm(id: string, late: boolean): Promise<Result<DoseView>>;
  skip(id: string): Promise<Result<DoseView>>;
  withdraw(id: string): Promise<Result<DoseView>>;
  retry(): void;
}

function doseName(view: DoseView): string {
  return `${view.medication.name} ${view.medication.dosage}`;
}

/** Loads today's doses, keeps them fresh, and wraps the dose actions. */
export function useToday(): UseTodayResult {
  const { doses, clock } = repositories;
  const [state, setState] = useState<LoadState>(() => ({
    status: 'loading',
    day: null,
    now: clock.now(),
    errorMessage: null,
  }));
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isStale = false;
    const load = async () => {
      try {
        const day = await doses.getDay(clock.now());
        if (!isStale) setState({ status: 'ready', day, now: clock.now(), errorMessage: null });
      } catch {
        if (!isStale) {
          setState((prev) => ({ ...prev, status: 'error', errorMessage: LOAD_ERROR }));
        }
      }
    };
    load();
    const unsubscribe = doses.subscribe(load);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      isStale = true;
      unsubscribe();
      clearInterval(timer);
    };
  }, [doses, clock, attempt]);

  const run = async (
    id: string,
    action: () => Promise<Result<DoseView>>,
    announce: (view: DoseView) => string,
  ): Promise<Result<DoseView>> => {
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
    confirm: (id, late) =>
      run(
        id,
        () => doses.confirm(id, { late }),
        (v) =>
          `${doseName(v)} logged as taken${late ? ' late' : ''} at ${formatTime(v.loggedAt ?? clock.now())}.`,
      ),
    skip: (id) => run(id, () => doses.skip(id), (v) => `${doseName(v)} recorded as skipped.`),
    withdraw: (id) =>
      run(id, () => doses.withdraw(id), (v) => `${doseName(v)} is no longer logged as taken.`),
    retry: () => {
      setState((prev) => ({ ...prev, status: 'loading', errorMessage: null }));
      setAttempt((n) => n + 1);
    },
  };
}

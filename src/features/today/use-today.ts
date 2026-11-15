import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { repositories } from '@/data';
import type { DayDoses, DoseView, Result } from '@/data/types';
import { queuedAnnouncement } from '@/domain/offline-copy';
import { reminders } from '@/features/reminders/reminders';
import { formatTime } from '@/lib/format';

const REFRESH_MS = 30_000;
/** Refresh just after a boundary, so the server-decided state has already changed. */
const BOUNDARY_SLACK_MS = 250;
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

/**
 * The earliest future time at which a dose's state or late-confirm option changes (D14). The
 * server's states also change at the grace and late deadlines (it-3 D14).
 */
export function nextBoundary(doses: readonly DoseView[], now: Date): Date | null {
  const times = doses
    .flatMap((d) => [d.lateOpensAt, d.guardEndsAt, d.opensAt, d.graceEndsAt, d.lateDeadline])
    .filter((t): t is Date => t !== undefined && t.getTime() > now.getTime())
    .map((t) => t.getTime());
  return times.length > 0 ? new Date(Math.min(...times)) : null;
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
    let boundaryTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleBoundary = (day: DayDoses) => {
      clearTimeout(boundaryTimer);
      const now = clock.now();
      const next = nextBoundary(day.doses, now);
      if (!next) return;
      boundaryTimer = setTimeout(load, next.getTime() - now.getTime() + BOUNDARY_SLACK_MS);
    };
    const load = async () => {
      try {
        const day = await doses.getDay(clock.now());
        if (isStale) return;
        setState({ status: 'ready', day, now: clock.now(), errorMessage: null });
        scheduleBoundary(day);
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
      clearTimeout(boundaryTimer);
    };
  }, [doses, clock, attempt]);

  const run = async (
    id: string,
    action: () => Promise<Result<DoseView>>,
    announce: (view: DoseView) => string,
    isHandled = false,
  ): Promise<Result<DoseView>> => {
    setPendingId(id);
    try {
      const result = await action();
      if (result.ok) {
        // Waiting to sync is never announced as saved (it-11).
        const { pendingSync } = result.data;
        AccessibilityInfo.announceForAccessibility(
          pendingSync ? queuedAnnouncement(result.data, pendingSync) : announce(result.data),
        );
      }
      // Confirmed or skipped, also when only on this phone or only the refresh failed: its
      // reminder goes at once (FR-29, it-11).
      const isKept = !result.ok && (result.error.code === 'RECORDED_NOT_REFRESHED' || result.error.code === 'SAVED_ON_PHONE');
      if (isHandled && (result.ok || isKept)) void reminders.doseHandled(id);
      // Recorded, but it could not be shown: say so (review round 2).
      if (isKept) AccessibilityInfo.announceForAccessibility(result.error.message);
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
        true,
      ),
    skip: (id) => run(id, () => doses.skip(id), (v) => `${doseName(v)} recorded as skipped.`, true),
    withdraw: (id) =>
      run(id, () => doses.withdraw(id), (v) => `${doseName(v)} is no longer logged as taken.`),
    retry: () => {
      setState((prev) => ({ ...prev, status: 'loading', errorMessage: null }));
      setAttempt((n) => n + 1);
    },
  };
}

import { useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { repositories } from '@/data';
import type { AsNeededDay, AsNeededErrorCode, AsNeededIntake } from '@/data/as-needed-types';
import type { AsNeededRepository, Clock } from '@/data/repository';
import type { Result } from '@/data/types';
import { nextAsNeededBoundary } from '@/domain/as-needed';
import { AS_NEEDED_COPY, recordedAnnouncement, withdrawnAnnouncement } from '@/domain/as-needed-copy';

const REFRESH_MS = 30_000;
/** Refresh just after a boundary, so the Undo row is already gone. */
const BOUNDARY_SLACK_MS = 250;

/** A read that could not reach Medify (the repositories' `ReadError` kind 'network'). */
function isNetworkFailure(error: unknown): boolean {
  return typeof error === 'object' && error !== null && (error as { kind?: unknown }).kind === 'network';
}

export type AsNeededStatus = 'loading' | 'error' | 'ready';

interface LoadState {
  status: AsNeededStatus;
  /** The last successful read. Kept when a later refresh fails. */
  day: AsNeededDay | null;
  now: Date;
  errorMessage: string | null;
  /** The last read failed because Medify could not be reached (it-11 Step 12). */
  isNetworkError: boolean;
}

export interface UseAsNeededOptions {
  repo?: AsNeededRepository;
  clock?: Clock;
}

export interface UseAsNeededResult extends LoadState {
  /** The medicine being recorded, or the intake being undone. */
  pendingId: string | null;
  /** `requestId` is made once per dialog and reused for every retry of that dialog. */
  record(
    medicationId: string,
    requestId: string,
    acknowledgeRecent: boolean,
  ): Promise<Result<AsNeededIntake, AsNeededErrorCode>>;
  withdraw(intakeId: string): Promise<Result<null, AsNeededErrorCode>>;
  retry(): void;
}

/**
 * Loads the as-needed medicines for Today, keeps them fresh, and wraps record and Undo
 * (it-9 D7). The server decides everything; this hook only reads, calls and announces.
 */
export function useAsNeeded({
  repo = repositories.asNeeded,
  clock = repositories.clock,
}: UseAsNeededOptions = {}): UseAsNeededResult {
  const [state, setState] = useState<LoadState>(() => ({
    status: 'loading',
    day: null,
    now: clock.now(),
    errorMessage: null,
    isNetworkError: false,
  }));
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isStale = false;
    let boundaryTimer: ReturnType<typeof setTimeout> | undefined;
    const scheduleBoundary = (day: AsNeededDay) => {
      clearTimeout(boundaryTimer);
      const now = clock.now();
      const next = nextAsNeededBoundary(day, now);
      if (!next) return;
      boundaryTimer = setTimeout(load, next.getTime() - now.getTime() + BOUNDARY_SLACK_MS);
    };
    const load = async () => {
      try {
        const day = await repo.getDay(clock.now());
        if (isStale) return;
        setState({ status: 'ready', day, now: clock.now(), errorMessage: null, isNetworkError: false });
        scheduleBoundary(day);
      } catch (error: unknown) {
        if (isStale) return;
        // Never hide the section silently: keep what was shown and say it may be out of date.
        setState((prev) => ({
          ...prev,
          status: 'error',
          errorMessage: prev.day ? AS_NEEDED_COPY.refreshFailed : AS_NEEDED_COPY.loadFailed,
          isNetworkError: isNetworkFailure(error),
        }));
      }
    };
    load();
    const unsubscribe = repo.subscribe(load);
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      isStale = true;
      unsubscribe();
      clearInterval(timer);
      clearTimeout(boundaryTimer);
    };
  }, [repo, clock, attempt]);

  const medicineOf = (medicationId: string) =>
    state.day?.medicines.find((m) => m.medicationId === medicationId);

  const record: UseAsNeededResult['record'] = async (medicationId, requestId, acknowledgeRecent) => {
    setPendingId(medicationId);
    try {
      const result = await repo.record(medicationId, { requestId, acknowledgeRecent });
      const medicine = medicineOf(medicationId);
      if (result.ok && medicine) {
        AccessibilityInfo.announceForAccessibility(
          recordedAnnouncement(medicine.name, medicine.dosage, result.data.takenAt),
        );
      }
      // Recorded on the server, only the answer was unreadable: say so.
      if (!result.ok && result.error.code === 'RECORDED_NOT_REFRESHED') {
        AccessibilityInfo.announceForAccessibility(result.error.message);
      }
      return result;
    } finally {
      setPendingId(null);
    }
  };

  const withdraw: UseAsNeededResult['withdraw'] = async (intakeId) => {
    setPendingId(intakeId);
    try {
      const medicine = state.day?.medicines.find((m) => m.todayIntakes.some((i) => i.id === intakeId));
      const intake = medicine?.todayIntakes.find((i) => i.id === intakeId);
      const result = await repo.withdraw(intakeId);
      if (result.ok && medicine && intake) {
        AccessibilityInfo.announceForAccessibility(
          withdrawnAnnouncement(medicine.name, medicine.dosage, intake.takenAt),
        );
      }
      return result;
    } finally {
      setPendingId(null);
    }
  };

  return {
    ...state,
    pendingId,
    record,
    withdraw,
    retry: () => {
      setState((prev) => ({ ...prev, status: 'loading', errorMessage: null, isNetworkError: false }));
      setAttempt((n) => n + 1);
    },
  };
}

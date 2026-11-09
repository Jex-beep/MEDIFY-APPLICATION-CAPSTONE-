import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { repositories } from '@/data';
import type { CompanionOverview, Notice } from '@/data/companion-types';
import type { CompanionRepository, NoticeRepository } from '@/data/repository';

import {
  CompanionsContext,
  EMPTY_OVERVIEW,
  unreadNotices,
  type CompanionsContextValue,
  type CompanionsStatus,
} from './use-companions';

const LOAD_ERROR = 'We could not reach Medify. Check your internet connection and try again.';

interface LoadState {
  status: CompanionsStatus;
  overview: CompanionOverview;
  notices: Notice[];
  errorMessage: string | null;
}

type Fetched = Pick<LoadState, 'status' | 'errorMessage'> & Partial<Pick<LoadState, 'overview' | 'notices'>>;

async function fetchState(
  companions: CompanionRepository,
  notices: NoticeRepository,
): Promise<Fetched> {
  try {
    const [overview, list] = await Promise.all([companions.overview(), notices.list()]);
    return { status: 'ready', overview, notices: list, errorMessage: null };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : LOAD_ERROR;
    return { status: 'error', errorMessage: message };
  }
}

/**
 * Holds the pairings and the inbox for the signed-in app (it-4 D14), reloading on every
 * realtime or local write signal. Mounted around the tabs, so the badge and the banner on
 * Today and Medicines always agree with the Companions tab.
 */
export function CompanionsProvider({ children }: { children: ReactNode }) {
  const { companions, notices } = repositories;
  const [state, setState] = useState<LoadState>({
    status: 'loading',
    overview: EMPTY_OVERVIEW,
    notices: [],
    errorMessage: null,
  });
  const isMounted = useRef(true);

  const reload = useCallback(async (): Promise<boolean> => {
    const next = await fetchState(companions, notices);
    // On failure keep what is on screen; only say that it could not be refreshed.
    if (isMounted.current) setState((prev) => ({ ...prev, ...next }));
    return next.status === 'ready';
  }, [companions, notices]);

  useEffect(() => {
    isMounted.current = true;
    const refresh = () => {
      void reload();
    };
    fetchState(companions, notices).then((next) => {
      if (isMounted.current) setState((prev) => ({ ...prev, ...next }));
    });
    const offCompanions = companions.subscribe(refresh);
    const offNotices = notices.subscribe(refresh);
    return () => {
      isMounted.current = false;
      offCompanions();
      offNotices();
    };
  }, [companions, notices, reload]);

  const unreadCount = unreadNotices(state.notices).length;
  const value: CompanionsContextValue = {
    ...state,
    unreadCount,
    incomingCount: state.overview.incoming.length,
    reload,
  };
  return <CompanionsContext.Provider value={value}>{children}</CompanionsContext.Provider>;
}

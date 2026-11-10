import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';

import { repositories } from '@/data';
import type { SupplyRepository } from '@/data/repository';
import type { SupplyItem } from '@/data/supply-types';

import { countLow, SupplyContext, type SupplyContextValue, type SupplyStatus } from './use-supply';

const LOAD_ERROR = 'We could not reach Medify. Check your internet connection and try again.';

interface LoadState {
  status: SupplyStatus;
  items: SupplyItem[];
  errorMessage: string | null;
}

type Fetched = Pick<LoadState, 'status' | 'errorMessage'> & Partial<Pick<LoadState, 'items'>>;

async function fetchSupply(supply: SupplyRepository): Promise<Fetched> {
  try {
    return { status: 'ready', items: await supply.list(), errorMessage: null };
  } catch (error) {
    const message = error instanceof Error && error.message ? error.message : LOAD_ERROR;
    return { status: 'error', errorMessage: message };
  }
}

/**
 * Holds Supply for the signed-in app (it-5 D10), reloading on every realtime or local write
 * signal. Mounted around the tabs, so the badge, the Today banner and the Supply tab agree.
 */
export function SupplyProvider({ children }: { children: ReactNode }) {
  const { supply } = repositories;
  const [state, setState] = useState<LoadState>({ status: 'loading', items: [], errorMessage: null });
  const isMounted = useRef(true);

  const reload = useCallback(async (): Promise<boolean> => {
    const next = await fetchSupply(supply);
    // On failure keep what is on screen; only say that it could not be refreshed.
    if (isMounted.current) setState((prev) => ({ ...prev, ...next }));
    return next.status === 'ready';
  }, [supply]);

  useEffect(() => {
    isMounted.current = true;
    fetchSupply(supply).then((next) => {
      if (isMounted.current) setState((prev) => ({ ...prev, ...next }));
    });
    const off = supply.subscribe(() => void reload());
    return () => {
      isMounted.current = false;
      off();
    };
  }, [supply, reload]);

  const value: SupplyContextValue = { ...state, lowCount: countLow(state.items), reload };
  return <SupplyContext.Provider value={value}>{children}</SupplyContext.Provider>;
}

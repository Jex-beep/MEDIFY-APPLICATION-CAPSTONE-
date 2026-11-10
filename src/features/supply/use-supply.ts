import { createContext, useContext } from 'react';

import type { SupplyItem } from '@/data/supply-types';

export type SupplyStatus = 'loading' | 'ready' | 'error';

export interface SupplyContextValue {
  status: SupplyStatus;
  /** Sorted: out, low, ok, as needed, not counted. */
  items: SupplyItem[];
  /** Items running low or run out: the tab badge and the Today banner (it-5 D7). */
  lowCount: number;
  errorMessage: string | null;
  /** Reloads the list; false when the read failed. */
  reload(): Promise<boolean>;
}

/** Outside the provider (isolated screen tests) the app simply has no supply data. */
const OUTSIDE: SupplyContextValue = {
  status: 'loading',
  items: [],
  lowCount: 0,
  errorMessage: null,
  reload: async () => false,
};

export const SupplyContext = createContext<SupplyContextValue>(OUTSIDE);

/** Supply for the signed-in user (it-5 D10). */
export function useSupply(): SupplyContextValue {
  return useContext(SupplyContext);
}

export function countLow(items: readonly SupplyItem[]): number {
  return items.filter((i) => i.state === 'low' || i.state === 'out').length;
}

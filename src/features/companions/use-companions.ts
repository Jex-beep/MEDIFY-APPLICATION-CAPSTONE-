import { createContext, useContext } from 'react';

import type { CompanionOverview, Notice } from '@/data/companion-types';

export type CompanionsStatus = 'loading' | 'ready' | 'error';

export interface CompanionsContextValue {
  status: CompanionsStatus;
  overview: CompanionOverview;
  notices: Notice[];
  unreadCount: number;
  incomingCount: number;
  errorMessage: string | null;
  /** Reloads overview and notices; false when the read failed. */
  reload(): Promise<boolean>;
}

export const EMPTY_OVERVIEW: CompanionOverview = {
  myCompanion: null,
  myRequest: null,
  incoming: [],
  lookingOutFor: [],
};

/** Outside the provider (isolated screen tests) the app simply has no companion data. */
const OUTSIDE: CompanionsContextValue = {
  status: 'loading',
  overview: EMPTY_OVERVIEW,
  notices: [],
  unreadCount: 0,
  incomingCount: 0,
  errorMessage: null,
  reload: async () => false,
};

export const CompanionsContext = createContext<CompanionsContextValue>(OUTSIDE);

/** Pairings, notices and the badge counts (it-4 D14). */
export function useCompanions(): CompanionsContextValue {
  return useContext(CompanionsContext);
}

/** Unread notices, newest first. */
export function unreadNotices(notices: readonly Notice[]): Notice[] {
  return notices.filter((n) => n.readAt === null);
}

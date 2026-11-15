import { useSyncExternalStore } from 'react';

import { offline } from '@/data';
import type { OfflineSnapshot } from '@/data/offline/offline-sync';

export interface OfflineStatus extends OfflineSnapshot {
  /** How many confirmations and skips wait on this phone. */
  pendingCount: number;
  /** The banner's "Try again": send what waits now. */
  syncNow(): void;
  /** Hides one "needs your attention" notice. */
  dismiss(requestId: string): void;
}

const subscribe = (listener: () => void) => offline.subscribe(listener);
const getSnapshot = () => offline.snapshot();

/**
 * Offline mode for the screens (it-11 Steps 8 to 12): whether the last Today read reached
 * Medify, when the shown list was saved, what waits to sync and what needs attention.
 * `isSupported` is false on the web and in mock mode: show nothing offline there.
 */
export function useOfflineStatus(): OfflineStatus {
  const snapshot = useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
  return {
    ...snapshot,
    pendingCount: snapshot.waiting.length,
    syncNow: () => offline.syncNow(),
    dismiss: (requestId) => offline.dismiss(requestId),
  };
}

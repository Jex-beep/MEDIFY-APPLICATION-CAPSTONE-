// Test-only builders for offline mode on the screens (it-11). Mock mode never shows offline,
// so component tests mock `useOfflineStatus` with these.
import type { AttentionItem, QueuedAction } from '@/data/offline/offline-types';

import type { OfflineStatus } from './use-offline-status';

/** 15 Nov 2026 h:m, local. */
export const on = (h: number, m = 0) => new Date(2026, 10, 15, h, m);

export function queued(over: Partial<QueuedAction> = {}): QueuedAction {
  return {
    requestId: 'req-1',
    ownerId: 'rosa',
    doseId: 'dose-1',
    action: 'confirm',
    actedAt: on(8, 5).toISOString(),
    label: 'Metformin 500 mg, 8:00 am',
    attempts: 0,
    lastAttemptAt: null,
    ...over,
  };
}

export function attentionItem(over: Partial<AttentionItem> = {}): AttentionItem {
  return {
    requestId: 'req-1',
    doseId: 'dose-1',
    action: 'confirm',
    actedAt: on(8, 5).toISOString(),
    label: 'Metformin 500 mg, 8:00 am',
    kind: 'refused',
    code: 'MDG01',
    ...over,
  };
}

/** Supported and online with nothing waiting, unless overridden. */
export function fakeOfflineStatus(over: Partial<OfflineStatus> = {}): OfflineStatus {
  const waiting = over.waiting ?? [];
  return {
    isSupported: true,
    isOffline: false,
    savedAt: null,
    waiting,
    attention: [],
    pendingCount: waiting.length,
    syncNow: jest.fn(),
    dismiss: jest.fn(),
    ...over,
  };
}

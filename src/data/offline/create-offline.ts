import { isGatewayError, type DoseGateway } from '../supabase/gateway';
import type { Hub } from '../supabase/realtime-hub';
import { SupabaseDoseRepository } from '../supabase/supabase-dose-repository';

import { OfflineDoseRepository } from './offline-dose-repository';
import { OfflineQueue } from './offline-queue';
import { OfflineStore } from './offline-store';
import { OfflineSync } from './offline-sync';
import type { TextStore } from './text-store';

export interface OfflineLayer {
  doses: OfflineDoseRepository;
  /** The plain Supabase repository inside (its per-session state is reset on sign-out). */
  inner: SupabaseDoseRepository;
  sync: OfflineSync;
}

/**
 * The phone's dose data with offline mode (it-11). `durable` holds the queue and the saved
 * account; `cache` holds the saved Today list. The heartbeat is sent only while nothing waits
 * (D6), and a saved action reloads Today through the hub.
 */
export function createOfflineLayer(
  gateway: DoseGateway,
  hub: Hub,
  stores: { durable: TextStore; cache: TextStore },
  nowMs: () => number = Date.now,
): OfflineLayer {
  const store = new OfflineStore(stores.durable, stores.cache);
  const queue = new OfflineQueue({
    store,
    nowMs,
    onSaved: () => hub.emit(),
    send: async (item, sentAt) => {
      const result = await gateway.recordAction({
        requestId: item.requestId,
        doseId: item.doseId,
        action: item.action,
        ownerId: item.ownerId,
        actedAt: item.actedAt,
        sentAt: sentAt.toISOString(),
      });
      return isGatewayError(result) ? result.error : null;
    },
  });
  const sync = new OfflineSync(queue, store);
  const inner = new SupabaseDoseRepository(gateway, hub, nowMs, { canVouchForSync: () => queue.canVouchForSync() });
  const doses = new OfflineDoseRepository({ inner, queue, store, sync, hub, nowMs });
  return { doses, inner, sync };
}

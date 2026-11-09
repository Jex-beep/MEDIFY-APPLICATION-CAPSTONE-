import type { Notice } from '../companion-types';
import type { Clock, NoticeRepository } from '../repository';
import type { Hub } from '../supabase/realtime-hub';

import type { MockCompanionStore } from './mock-companion-store';

const LIST_LIMIT = 50;

/** The mock inbox (D15): newest first, read marks are immutable updates. */
export class MockNoticeRepository implements NoticeRepository {
  private readonly store: MockCompanionStore;
  private readonly hub: Hub;
  private readonly clock: Clock;

  constructor(store: MockCompanionStore, hub: Hub, clock: Clock) {
    this.store = store;
    this.hub = hub;
    this.clock = clock;
  }

  async list(): Promise<Notice[]> {
    await Promise.resolve();
    return [...this.store.get().notices]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, LIST_LIMIT);
  }

  async markRead(ids: readonly string[]): Promise<void> {
    await Promise.resolve();
    if (ids.length === 0) return;
    const now = this.clock.now();
    const wanted = new Set(ids);
    this.store.update((d) => ({
      ...d,
      notices: d.notices.map((n) => (wanted.has(n.id) && !n.readAt ? { ...n, readAt: now } : n)),
    }));
    this.hub.emit();
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }
}

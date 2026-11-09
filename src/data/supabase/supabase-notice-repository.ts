import type { Notice } from '../companion-types';
import type { Clock, NoticeRepository } from '../repository';

import type { CompanionGateway } from './companion-gateway';
import { isGatewayError, isUuid } from './gateway';
import { noticeFromRow } from './notice-mapper';
import { ReadError } from './read-error';
import type { Hub } from './realtime-hub';
import { readErrorMessage, RPC_MESSAGES } from './rpc-errors';

/** mark_notices_read takes at most this many ids. */
export const MARK_READ_LIMIT = 100;

/** The in-app inbox on Supabase (it-4 D6, D13). */
export class SupabaseNoticeRepository implements NoticeRepository {
  private readonly gateway: CompanionGateway;
  private readonly hub: Hub;
  private readonly clock: Clock;

  constructor(gateway: CompanionGateway, hub: Hub, clock: Clock) {
    this.gateway = gateway;
    this.hub = hub;
    this.clock = clock;
  }

  async list(): Promise<Notice[]> {
    const result = await this.gateway.listNotices();
    if (isGatewayError(result)) throw new ReadError(result.error.kind, readErrorMessage(result.error));
    if (!Array.isArray(result.data)) throw new ReadError('invalid', RPC_MESSAGES.unknown);
    const now = this.clock.now();
    return result.data
      .map((row, index) => noticeFromRow(row, `unreadable-${index}`, now))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  /** Best effort: an unread mark that fails is retried on the next visit. */
  async markRead(ids: readonly string[]): Promise<void> {
    const valid = ids.filter(isUuid).slice(0, MARK_READ_LIMIT);
    if (valid.length === 0) return;
    const result = await this.gateway.markNoticesRead(valid);
    if (!isGatewayError(result)) this.hub.emit();
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }
}

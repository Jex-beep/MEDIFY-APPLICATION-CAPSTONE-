import type { RecordScope } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';

import { useRecordRead } from './use-record-read';

export function scopeKey(scope: RecordScope): string {
  return scope.kind === 'self' ? 'self' : `companion:${scope.pairingId}`;
}

/** Whose record, the owner's today and the medicines (from the server, never the device date). */
export function useRecordContext(scope: RecordScope, repo: RecordRepository) {
  return useRecordRead(repo, scopeKey(scope), () => repo.context(scope));
}

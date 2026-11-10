import type { RecordScope } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import type { DayRange } from '@/domain/record-range';

import { scopeKey } from './use-record-context';
import { useRecordRead } from './use-record-read';

/** A summary for one range; reloads on every dose change and on focus. Waits while `range` is null. */
export function useRecordSummary(scope: RecordScope, range: DayRange | null, repo: RecordRepository) {
  const key = `${scopeKey(scope)}|${range?.from ?? ''}|${range?.to ?? ''}`;
  return useRecordRead(repo, key, range ? () => repo.summary(scope, range.from, range.to) : null);
}

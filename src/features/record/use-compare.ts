import type { RecordSummary } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import type { DayRange } from '@/domain/record-range';

import { useRecordRead } from './use-record-read';

const SELF = { kind: 'self' } as const;

/** Two summaries, read in parallel; reloads on every dose change and on focus. */
export function useCompare(repo: RecordRepository, a: DayRange, b: DayRange) {
  const key = `${a.from}|${a.to}|${b.from}|${b.to}`;
  return useRecordRead<[RecordSummary, RecordSummary]>(repo, key, () =>
    Promise.all([repo.summary(SELF, a.from, a.to), repo.summary(SELF, b.from, b.to)]),
  );
}

import { Chip } from '@/components/ui/Chip';
import type { HistoryOutcome } from '@/data/record-types';
import { HISTORY_OUTCOME_LABELS, HISTORY_OUTCOME_TONES } from '@/domain/record-copy';

/**
 * "Taken", "Confirmed late", "Skipped on purpose", "Not confirmed", or "As needed" for an
 * intake in History: the text is always shown.
 */
export function OutcomeChip({ outcome }: { outcome: HistoryOutcome }) {
  return (
    <Chip label={HISTORY_OUTCOME_LABELS[outcome]} tone={HISTORY_OUTCOME_TONES[outcome]} isOutlined={outcome === 'late'} />
  );
}

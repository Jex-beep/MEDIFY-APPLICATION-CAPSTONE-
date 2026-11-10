import { Chip } from '@/components/ui/Chip';
import type { DoseOutcome } from '@/data/record-types';
import { OUTCOME_LABELS, OUTCOME_TONES } from '@/domain/record-copy';

/** "Taken", "Confirmed late", "Skipped on purpose", "Not confirmed": the text is always shown. */
export function OutcomeChip({ outcome }: { outcome: DoseOutcome }) {
  return <Chip label={OUTCOME_LABELS[outcome]} tone={OUTCOME_TONES[outcome]} isOutlined={outcome === 'late'} />;
}

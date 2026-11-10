import type { RecordSummary } from '@/data/record-types';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';

import { MedicineOutcomeCard } from './MedicineOutcomeCard';
import { OutcomeLegend } from './OutcomeLegend';
import { SummaryCard } from './SummaryCard';
import type { ReadState } from './use-record-read';

type RecordSummaryBodyProps = {
  state: ReadState<RecordSummary>;
  onRetry: () => void;
};

/** The summary card, the legend and one card per medicine; shared by Record and a companion's view. */
export function RecordSummaryBody({ state, onRetry }: RecordSummaryBodyProps) {
  if (state.status === 'loading') return <TodaySkeleton />;
  if (state.status !== 'ready') return <TodayError message={state.message} onRetry={onRetry} />;
  const summary = state.data;
  return (
    <>
      <SummaryCard totals={summary.totals} />
      {summary.byMedicine.length > 0 && <OutcomeLegend />}
      {summary.byMedicine.map((m) => (
        <MedicineOutcomeCard key={m.medicationId} medicine={m} />
      ))}
    </>
  );
}

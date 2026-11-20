import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { repositories } from '@/data';
import type { RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { isSoFar, monthOf, rangeLabel, weekOf, type DayRange } from '@/domain/record-range';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { useLayout } from '@/hooks/use-layout';
import { elevation, layout, palette, radii, spacing } from '@/theme';

import { MissedReportCard } from './MissedReportCard';
import { RecordLinks } from './RecordLinks';
import { RecordSummaryBody } from './RecordSummaryBody';
import { SaveRecordCard } from './SaveRecordCard';
import { SaveRecordDialog } from './SaveRecordDialog';
import { useRecordContext } from './use-record-context';
import { useRecordSummary } from './use-record-summary';

export type PeriodMode = 'week' | 'month';

export const PERIOD_OPTIONS = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
] as const;

const SELF = { kind: 'self' } as const;

export function periodRange(mode: PeriodMode, today: string): DayRange {
  return mode === 'week' ? weekOf(today) : monthOf(today);
}

/** "14 – 20 September 2026, so far". */
export function periodLabel(range: DayRange, today: string): string {
  return `${rangeLabel(range)}${isSoFar(range, today) ? ', so far' : ''}`;
}

/** Up to today: the save form's default range for this week or month. */
function savedRange(range: DayRange, today: string): DayRange {
  return { from: range.from, to: range.to > today ? today : range.to };
}

function EmptyRecord() {
  return (
    <View style={styles.empty}>
      <AppText variant="heading">Nothing to show yet</AppText>
      <AppText tone="textMuted">Your record fills in as you confirm or skip your doses.</AppText>
      <Button label="Go to Today" onPress={() => router.navigate('/')} />
    </View>
  );
}

function SaveSection({ context, repo, range }: { context: RecordContext; repo: RecordRepository; range: DayRange }) {
  const { isWide } = useLayout();
  const [isOpen, setIsOpen] = useState(false);
  const initial = savedRange(range, context.localToday);
  if (isWide) return <SaveRecordCard context={context} repository={repo} initialRange={initial} />;
  return (
    <>
      <Button label="Save this record" variant="secondary" onPress={() => setIsOpen(true)} />
      {isOpen && (
        <SaveRecordDialog isVisible onClose={() => setIsOpen(false)} context={context} repository={repo} initialRange={initial} />
      )}
    </>
  );
}

/** Record (157, 179): this week or this month, per medicine, and Save this record. */
export function RecordScreen({ repository = repositories.record }: { repository?: RecordRepository }) {
  const [mode, setMode] = useState<PeriodMode>('week');
  const context = useRecordContext(SELF, repository);
  const ctx = context.state.status === 'ready' ? context.state.data : null;
  const range = ctx ? periodRange(mode, ctx.localToday) : null;
  const summary = useRecordSummary(SELF, range, repository);

  const body = () => {
    if (context.state.status === 'error') return <TodayError message={context.state.message} onRetry={context.reload} />;
    if (!ctx || !range) return <TodaySkeleton />;
    if (ctx.medicines.length === 0) return <EmptyRecord />;
    return (
      <>
        <View style={styles.meta}>
          <AppText tone="textMuted">{periodLabel(range, ctx.localToday)}</AppText>
          <RecordLinks />
        </View>
        <RecordSummaryBody state={summary.state} onRetry={summary.reload} />
        {summary.state.status === 'ready' && <SaveSection context={ctx} repo={repository} range={range} />}
      </>
    );
  };

  return (
    <Screen>
      <View style={styles.column}>
        <AppText variant="display" accessibilityRole="header">
          Your record
        </AppText>
        <MissedReportCard repository={repository} />
        <SegmentedControl label="Period" options={PERIOD_OPTIONS} value={mode} onChange={setMode} />
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  meta: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: spacing.sm },
  empty: {
    gap: spacing.md,
    alignItems: 'flex-start',
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: palette.light.surface,
    boxShadow: elevation.card,
  },
});

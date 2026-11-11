import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceDialog } from '@/components/ui/ChoiceDialog';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { repositories } from '@/data';
import type { OutcomeCounts, RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { countChange, OUTCOME_LABELS, OUTCOME_ORDER, percentChange, percentText } from '@/domain/record-copy';
import { onTimePercent } from '@/domain/record-outcome';
import { rangeLabel, recentMonths, recentWeeks, shortRangeLabel, type DayRange } from '@/domain/record-range';
import { BackLink } from '@/features/companions/BackLink';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { elevation, layout, palette, radii, spacing } from '@/theme';

import { useCompare } from './use-compare';
import { useRecordContext } from './use-record-context';

type Mode = 'weeks' | 'months';
const MODES = [
  { value: 'weeks', label: 'Weeks' },
  { value: 'months', label: 'Months' },
] as const;
export const COMPARE_NOTE = 'Confirmed late is counted on its own, not as on time or as missed.';

const keyOf = (r: DayRange) => `${r.from}|${r.to}`;
const label = (mode: Mode, r: DayRange) => (mode === 'weeks' ? shortRangeLabel(r, true) : rangeLabel(r));

function Row({ name, a, b, change, isTotal }: { name: string; a: string; b: string; change: string; isTotal?: boolean }) {
  const variant = isTotal ? 'bodyStrong' : 'body';
  return (
    <View style={[styles.row, isTotal && styles.total]} accessible accessibilityLabel={`${name}: ${a}, then ${b}. Change ${change}`}>
      <AppText variant={variant} style={styles.name}>{name}</AppText>
      <AppText variant={variant} style={styles.num}>{a}</AppText>
      <AppText variant={variant} style={styles.num}>{b}</AppText>
      <AppText variant={variant} style={styles.num}>{change}</AppText>
    </View>
  );
}

function Table({ repo, mode, a, b }: { repo: RecordRepository; mode: Mode; a: DayRange; b: DayRange }) {
  const { state, reload } = useCompare(repo, a, b);
  if (state.status === 'loading') return <TodaySkeleton />;
  if (state.status !== 'ready') return <TodayError message={state.message} onRetry={reload} />;
  const [sa, sb] = state.data;
  const pa = onTimePercent(sa.totals);
  const pb = onTimePercent(sb.totals);
  const n = (c: OutcomeCounts, o: (typeof OUTCOME_ORDER)[number]) => String(c[o]);
  return (
    <View style={styles.card}>
      <Row name="Period" a={label(mode, a)} b={label(mode, b)} change="Change" />
      {OUTCOME_ORDER.map((o) => (
        <Row key={o} name={OUTCOME_LABELS[o]} a={n(sa.totals, o)} b={n(sb.totals, o)} change={countChange(sa.totals[o], sb.totals[o])} />
      ))}
      <Row name="Taken on time" a={percentText(pa)} b={percentText(pb)} change={percentChange(pa, pb)} isTotal />
    </View>
  );
}

function Compare({ context, repo }: { context: RecordContext; repo: RecordRepository }) {
  const [mode, setMode] = useState<Mode>('weeks');
  const choices = mode === 'weeks'
    ? recentWeeks(context.localToday, context.earliestDay)
    : recentMonths(context.localToday, context.earliestDay);
  const [picked, setPicked] = useState<Record<Mode, [DayRange, DayRange] | null>>({ weeks: null, months: null });
  const pair = picked[mode] ?? [choices[1] ?? choices[0], choices[0]];
  const [open, setOpen] = useState<0 | 1 | null>(null);
  const options = choices.map((r) => ({ value: keyOf(r), label: label(mode, r) }));
  const choose = (side: 0 | 1, key: string) => {
    const r = choices.find((c) => keyOf(c) === key);
    if (!r) return;
    const next: [DayRange, DayRange] = side === 0 ? [r, pair[1]] : [pair[0], r];
    setPicked((p) => ({ ...p, [mode]: next }));
  };
  return (
    <>
      <SegmentedControl label="Compare" options={MODES} value={mode} onChange={setMode} />
      <View style={styles.pickers}>
        {([0, 1] as const).map((side) => (
          <Button key={side} variant="secondary" label={`${label(mode, pair[side])} ▾`}
            accessibilityLabel={`${side === 0 ? 'First' : 'Second'} ${mode === 'weeks' ? 'week' : 'month'}: ${label(mode, pair[side])}`}
            onPress={() => setOpen(side)} />
        ))}
      </View>
      {open !== null && (
        <ChoiceDialog title={mode === 'weeks' ? 'Choose a week' : 'Choose a month'} options={options}
          value={keyOf(pair[open])} onClose={() => setOpen(null)} onApply={(k) => choose(open, k)} />
      )}
      <Table repo={repo} mode={mode} a={pair[0]} b={pair[1]} />
      <AppText tone="textMuted">{COMPARE_NOTE}</AppText>
    </>
  );
}

/** Compare periods (158 bottom, 180): two weeks or two months side by side. */
export function CompareScreen({ repository = repositories.record }: { repository?: RecordRepository }) {
  const context = useRecordContext({ kind: 'self' }, repository);
  const body = () => {
    if (context.state.status === 'loading') return <TodaySkeleton />;
    if (context.state.status !== 'ready') return <TodayError message={context.state.message} onRetry={context.reload} />;
    return <Compare context={context.state.data} repo={repository} />;
  };
  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="Your record" href="/record" />
        <AppText variant="display" accessibilityRole="header">Compare periods</AppText>
        <AppText tone="textMuted">Put two weeks or two months side by side.</AppText>
        {body()}
      </View>
    </Screen>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  pickers: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: { borderRadius: radii.lg, backgroundColor: c.surface, boxShadow: elevation.card, overflow: 'hidden' },
  row: {
    flexDirection: 'row',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  total: { backgroundColor: c.takenSoft, borderBottomWidth: 0 },
  name: { flex: 2 },
  num: { flex: 1, textAlign: 'right' },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { ChoiceDialog } from '@/components/ui/ChoiceDialog';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { gridCells, mostUnconfirmedText } from '@/domain/record-patterns';
import { nextWeek, previousWeek, shortRangeLabel, weekOf } from '@/domain/record-range';
import { BackLink } from '@/features/companions/BackLink';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { useLayout } from '@/hooks/use-layout';
import { elevation, layout, palette, radii, spacing } from '@/theme';

import { PeriodGrid } from './PeriodGrid';
import { TrendCard } from './TrendCard';
import { TREND_OPTIONS, usePatterns, type TrendChoice } from './use-patterns';
import { useRecordContext } from './use-record-context';

const LEGEND = 'Doses taken out of doses due. A red cell has at least one dose not confirmed.';

function Patterns({ context, repo }: { context: RecordContext; repo: RecordRepository }) {
  const today = context.localToday;
  const thisWeek = weekOf(today);
  const firstWeek = weekOf(context.earliestDay ?? today);
  const [week, setWeek] = useState(thisWeek);
  const [choice, setChoice] = useState<TrendChoice>('months3');
  const [isPicking, setIsPicking] = useState(false);
  const { width } = useLayout();
  const { grid, series, trend } = usePatterns(repo, week, choice, today);
  const choiceLabel = TREND_OPTIONS.find((o) => o.value === choice)?.label ?? '';

  const gridBody = () => {
    if (grid.state.status === 'loading') return <TodaySkeleton />;
    if (grid.state.status !== 'ready') return <TodayError message={grid.state.message} onRetry={grid.reload} />;
    return (
      <>
        <PeriodGrid cells={gridCells(grid.state.data.cells, week)} width={width} />
        <AppText variant="bodyStrong">{mostUnconfirmedText(grid.state.data.cells)}</AppText>
      </>
    );
  };

  const trendBody = () => {
    if (series.state.status === 'loading') return <TodaySkeleton />;
    if (series.state.status !== 'ready') return <TodayError message={series.state.message} onRetry={series.reload} />;
    return <TrendCard series={series.state.data} range={trend} bucket={trend.bucket} />;
  };

  return (
    <>
      <View style={styles.card}>
        <AppText variant="heading" accessibilityRole="header">
          {week.from === thisWeek.from ? 'This week by time of day' : 'By time of day'}
        </AppText>
        <AppText tone="textMuted" accessibilityLiveRegion="polite">
          {shortRangeLabel(week, true)} · {LEGEND}
        </AppText>
        <View style={styles.row}>
          <Button label="Earlier week" variant="secondary" isDisabled={week.from <= firstWeek.from}
            onPress={() => setWeek(previousWeek(week))} />
          <Button label="Later week" variant="secondary" isDisabled={week.from >= thisWeek.from}
            onPress={() => setWeek(nextWeek(week))} />
        </View>
        {gridBody()}
      </View>
      <View style={styles.card}>
        <View style={styles.trendHead}>
          <AppText variant="heading" accessibilityRole="header" style={styles.flex}>
            Trend by medicine
          </AppText>
          <Button label={`${choiceLabel} ▾`} variant="secondary" accessibilityLabel={`Trend range: ${choiceLabel}`}
            onPress={() => setIsPicking(true)} />
        </View>
        {trendBody()}
      </View>
      {isPicking && (
        <ChoiceDialog title="Trend range" options={TREND_OPTIONS} value={choice} onClose={() => setIsPicking(false)}
          onApply={setChoice} />
      )}
    </>
  );
}

/** Patterns (159, 180): unconfirmed doses by day and time of day, and each medicine's trend. */
export function PatternsScreen({ repository = repositories.record }: { repository?: RecordRepository }) {
  const context = useRecordContext({ kind: 'self' }, repository);
  const body = () => {
    if (context.state.status === 'loading') return <TodaySkeleton />;
    if (context.state.status !== 'ready') return <TodayError message={context.state.message} onRetry={context.reload} />;
    return <Patterns context={context.state.data} repo={repository} />;
  };
  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="Your record" href="/record" />
        <AppText variant="display" accessibilityRole="header">Patterns</AppText>
        <AppText tone="textMuted">When doses tend to go unconfirmed, and how each medicine is going.</AppText>
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: palette.light.surface,
    boxShadow: elevation.card,
  },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  trendHead: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.sm },
  flex: { flexGrow: 1 },
});

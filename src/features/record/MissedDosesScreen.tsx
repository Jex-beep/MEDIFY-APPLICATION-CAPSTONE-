import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { medicineTitle, missedHeader, missedLine } from '@/domain/record-copy';
import { lastCompleteWeek, nextWeek, previousWeek, rangeLabel, weekOf, type DayRange } from '@/domain/record-range';
import { BackLink } from '@/features/companions/BackLink';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { isValidDayKey } from '@/lib/dates';
import { elevation, layout, palette, radii, spacing } from '@/theme';

import { useRecordRead } from './use-record-read';
import { useRecordContext } from './use-record-context';

export const MISSED_NOTE = 'This report covers Monday to Sunday. Only you get this report. Your companion is not sent it.';
export const NONE_MISSED = 'No doses were left unconfirmed that week.';
const SELF = { kind: 'self' } as const;

export function moreNotShown(n: number): string {
  return `and ${n} more not shown`;
}
const LIMIT = 100;

/** The week to open (it-14): `?week=` inside the first .. last complete week; otherwise the last. */
export function openingWeek(param: string | undefined, first: DayRange, last: DayRange): DayRange {
  if (!isValidDayKey(param)) return last;
  const week = weekOf(param);
  if (week.from < first.from) return first;
  return week.from > last.from ? last : week;
}

function useMissed(repo: RecordRepository, week: DayRange) {
  return useRecordRead(repo, week.from, () =>
    repo.history(SELF, { ...week, outcome: 'notConfirmed', sort: 'dateAsc', offset: 0, limit: LIMIT }),
  );
}

/**
 * Seeing the last complete week's list marks its weekly report read (it-14 D5), once per visit.
 * That week is the only one a report card is ever shown for. A failed mark is not shown: the
 * card stays and the next visit marks it again.
 */
function useMarkReportRead(repo: RecordRepository, isLastWeekShown: boolean, week: DayRange) {
  const isMarked = useRef(false);
  useEffect(() => {
    if (isMarked.current || !isLastWeekShown) return;
    isMarked.current = true;
    repo.markMissedReportRead(week.from).catch(() => undefined);
  }, [repo, isLastWeekShown, week.from]);
}

type MissedProps = { context: RecordContext; repo: RecordRepository; weekParam?: string };

function Missed({ context, repo, weekParam }: MissedProps) {
  const last = lastCompleteWeek(context.localToday);
  const first = weekOf(context.earliestDay ?? context.localToday);
  const [week, setWeek] = useState(() => openingWeek(weekParam, first, last));
  const { state, reload } = useMissed(repo, week);
  useMarkReportRead(repo, state.status === 'ready' && week.from === last.from, last);

  const list = () => {
    if (state.status === 'loading') return <TodaySkeleton />;
    if (state.status !== 'ready') return <TodayError message={state.message} onRetry={reload} />;
    const { rows, total } = state.data;
    return (
      <>
        <AppText tone="textMuted" accessibilityLiveRegion="polite">
          {missedHeader(rangeLabel(week), total)}
        </AppText>
        {rows.length === 0 ? (
          <AppText>{NONE_MISSED}</AppText>
        ) : (
          rows.map((r) => (
            <View key={r.id} style={styles.card} accessible>
              <AppText variant="bodyStrong">{medicineTitle(r, true)}</AppText>
              <AppText tone="textMuted">{missedLine(r)}</AppText>
            </View>
          ))
        )}
        {total > rows.length && <AppText tone="textMuted">{moreNotShown(total - rows.length)}</AppText>}
      </>
    );
  };

  return (
    <>
      <View style={styles.row}>
        <Button label="Earlier week" variant="secondary" isDisabled={week.from <= first.from} onPress={() => setWeek(previousWeek(week))} />
        <Button label="Later week" variant="secondary" isDisabled={week.from >= last.from} onPress={() => setWeek(nextWeek(week))} />
      </View>
      {list()}
      <NoticeBox tone="neutral">{MISSED_NOTE}</NoticeBox>
    </>
  );
}

/**
 * Missed doses (159, 180): last full week's doses not confirmed in time, or the week in `?week=`.
 * The list is worked out when opened; the weekly report (it-14) stores only the week and the
 * count. Owner only.
 */
export function MissedDosesScreen({
  repository = repositories.record,
  week,
}: {
  repository?: RecordRepository;
  /** ?week=YYYY-MM-DD: any day of the week to open; checked and clamped here. */
  week?: string;
}) {
  const context = useRecordContext(SELF, repository);
  const body = () => {
    if (context.state.status === 'loading') return <TodaySkeleton />;
    if (context.state.status !== 'ready') return <TodayError message={context.state.message} onRetry={context.reload} />;
    return <Missed context={context.state.data} repo={repository} weekParam={week} />;
  };
  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="Your record" href="/record" />
        <AppText variant="display" accessibilityRole="header">Missed doses</AppText>
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: palette.light.surface,
    boxShadow: elevation.card,
  },
});

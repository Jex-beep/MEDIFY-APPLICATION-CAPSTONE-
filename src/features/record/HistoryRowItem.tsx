import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { HistoryRow } from '@/data/record-types';
import {
  clockText,
  dayMonth,
  HISTORY_OUTCOME_LABELS,
  historyLine,
  medicineTitle,
  NO_VALUE,
  withdrawnLine,
} from '@/domain/record-copy';
import { palette, radii, spacing } from '@/theme';

import { OutcomeChip } from './OutcomeChip';

type HistoryRowItemProps = {
  row: HistoryRow;
  isWide: boolean;
};

const WINDOW_NAMES = { morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening' } as const;

function recordedAt(row: HistoryRow): string {
  if (row.outcome === 'skipped') return row.skippedTime ? clockText(row.skippedTime) : NO_VALUE;
  if (row.outcome === 'notConfirmed') return NO_VALUE;
  return row.confirmedTime ? clockText(row.confirmedTime) : NO_VALUE;
}

/** One dose in the history: a table row on wide screens (158), a stacked card on mobile (179). */
export function HistoryRowItem({ row, isWide }: HistoryRowItemProps) {
  const title = medicineTitle(row);
  const line = historyLine(row);
  const withdrawn = withdrawnLine(row);
  const spoken = [title, HISTORY_OUTCOME_LABELS[row.outcome], line, withdrawn].filter(Boolean).join('. ');

  if (isWide) {
    // An as-needed intake has no scheduled time (it-9 D6).
    const scheduled =
      row.outcome === 'asNeeded'
        ? HISTORY_OUTCOME_LABELS.asNeeded
        : `${row.window ? WINDOW_NAMES[row.window] : clockText(row.localTime)}, ${dayMonth(row.day)}`;
    return (
      <View style={styles.tableRow} accessible accessibilityLabel={spoken}>
        <AppText variant="bodyStrong" style={styles.cellWide}>
          {title}
        </AppText>
        <AppText style={styles.cell}>{scheduled}</AppText>
        <View style={styles.cell}>
          <OutcomeChip outcome={row.outcome} />
        </View>
        <View style={styles.cell}>
          <AppText>{recordedAt(row)}</AppText>
          {withdrawn && <AppText tone="textMuted">{withdrawn}</AppText>}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.card} accessible accessibilityLabel={spoken}>
      <View style={styles.header}>
        <AppText variant="bodyStrong" style={styles.flex}>
          {title}
        </AppText>
        <OutcomeChip outcome={row.outcome} />
      </View>
      <AppText tone="textMuted">{line}</AppText>
      {withdrawn && <AppText tone="textMuted">{withdrawn}</AppText>}
    </View>
  );
}

/** The column titles above wide rows. */
export function HistoryTableHeader() {
  return (
    <View style={[styles.tableRow, styles.headRow]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <AppText variant="label" tone="textMuted" style={styles.cellWide}>
        Medicine
      </AppText>
      <AppText variant="label" tone="textMuted" style={styles.cell}>
        Scheduled
      </AppText>
      <AppText variant="label" tone="textMuted" style={styles.cell}>
        Status
      </AppText>
      <AppText variant="label" tone="textMuted" style={styles.cell}>
        Confirmed at
      </AppText>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.md,
    backgroundColor: c.surface,
    borderWidth: 1,
    borderColor: c.border,
  },
  header: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.md },
  flex: { flex: 1 },
  tableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    backgroundColor: c.surface,
  },
  headRow: { backgroundColor: c.surfaceMuted, paddingVertical: spacing.sm },
  cellWide: { flex: 3 },
  cell: { flex: 2 },
});

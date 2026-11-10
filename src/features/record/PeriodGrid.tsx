import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { PeriodOfDay } from '@/data/types';
import { NO_VALUE } from '@/domain/record-copy';
import { cellLabel, SHORT_WEEKDAYS, TINY_WEEKDAYS, type GridCell } from '@/domain/record-patterns';
import { palette, radii, spacing } from '@/theme';

/** Below this width the grid turns: days become rows, so nothing scrolls sideways (NFR-28). */
export const TRANSPOSE_BELOW = 360;
/** Below this width the weekdays shorten to "Mo".."Su". */
const TINY_BELOW = 400;

const PERIODS: readonly { period: PeriodOfDay; label: string }[] = [
  { period: 'morning', label: 'Morning' },
  { period: 'afternoon', label: 'Afternoon' },
  { period: 'evening', label: 'Evening' },
];

function Cell({ cell }: { cell: GridCell }) {
  return (
    <View
      style={[styles.cell, cell.isMarked && styles.marked, cell.isEmpty && styles.emptyCell]}
      accessible
      accessibilityLabel={cellLabel(cell)}>
      <AppText variant={cell.isMarked ? 'bodyStrong' : 'body'} tone={cell.isMarked ? 'alertStrong' : 'takenStrong'}>
        {cell.isEmpty ? NO_VALUE : `${cell.taken}/${cell.due}`}
      </AppText>
    </View>
  );
}

type PeriodGridProps = {
  /** 21 cells: day by day, morning / afternoon / evening (gridCells). */
  cells: readonly GridCell[];
  width: number;
};

/** By time of day (159, 180): "taken/due" per part of the day; a not-confirmed dose marks the cell. */
export function PeriodGrid({ cells, width }: PeriodGridProps) {
  const days = SHORT_WEEKDAYS.map((_, i) => cells.filter((c) => c.weekday === i));
  const dayNames = width < TINY_BELOW ? TINY_WEEKDAYS : SHORT_WEEKDAYS;
  const at = (weekday: number, period: PeriodOfDay) => days[weekday].find((c) => c.period === period);

  if (width < TRANSPOSE_BELOW) {
    return (
      <View style={styles.grid} testID="period-grid-transposed">
        <View style={styles.row}>
          <View style={styles.rowHead} />
          {PERIODS.map((p) => (
            <AppText key={p.period} variant="label" tone="textMuted" style={styles.head}>
              {p.label.slice(0, 3)}
            </AppText>
          ))}
        </View>
        {dayNames.map((name, weekday) => (
          <View key={name} style={styles.row}>
            <AppText variant="label" style={styles.rowHead}>{name}</AppText>
            {PERIODS.map((p) => {
              const cell = at(weekday, p.period);
              return cell ? <Cell key={p.period} cell={cell} /> : null;
            })}
          </View>
        ))}
      </View>
    );
  }

  return (
    <View style={styles.grid} testID="period-grid">
      <View style={styles.row}>
        <View style={styles.rowHead} />
        {dayNames.map((name) => (
          <AppText key={name} variant="label" tone="textMuted" style={styles.head}>
            {name}
          </AppText>
        ))}
      </View>
      {PERIODS.map((p) => (
        <View key={p.period} style={styles.row}>
          <AppText variant="label" style={styles.rowHead}>{p.label}</AppText>
          {dayNames.map((name, weekday) => {
            const cell = at(weekday, p.period);
            return cell ? <Cell key={name} cell={cell} /> : null;
          })}
        </View>
      ))}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  grid: { gap: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  rowHead: { flex: 2, minWidth: 0 },
  head: { flex: 1, textAlign: 'center' },
  cell: {
    flex: 1,
    minHeight: spacing.xxl,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: c.takenSoft,
  },
  marked: { backgroundColor: c.alertSoft, borderColor: c.alertBorder },
  emptyCell: { backgroundColor: c.surfaceMuted },
});

import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { PeriodOfDay } from '@/data/types';
import { NO_VALUE } from '@/domain/record-copy';
import { cellLabel, SHORT_WEEKDAYS, TINY_WEEKDAYS, type GridCell } from '@/domain/record-patterns';
import { useCardWidth } from '@/hooks/use-card-width';
import { palette, radii, spacing, useTextScale } from '@/theme';

import { cellsPerRow, periodGridLayout } from './period-grid-layout';

const PERIODS: readonly { period: PeriodOfDay; label: string }[] = [
  { period: 'morning', label: 'Morning' },
  { period: 'afternoon', label: 'Afternoon' },
  { period: 'evening', label: 'Evening' },
];
const DAYS = SHORT_WEEKDAYS.length;
/** A stacked day cell is at least this wide at default text ("Mo" over "2/2"). */
const MIN_CELL = 36;
/** Room per character of a count at default text (a digit is about 0.55 em of 16), plus the border. */
const CHAR_WIDTH = 9;
const CELL_EDGES = 8;
const GAP = spacing.xs;
/** One line in a cell: shrinks a little on native ("10/12") rather than being cut to "1…". */
const ONE_LINE = Platform.OS === 'web'
  ? { numberOfLines: 1 }
  : { numberOfLines: 1, adjustsFontSizeToFit: true, minimumFontScale: 0.75 };

const countText = (cell: GridCell) => (cell.isEmpty ? NO_VALUE : `${cell.taken}/${cell.due}`);

function Cell({ cell, dayName, style }: { cell: GridCell; dayName?: string; style: StyleProp<ViewStyle> }) {
  return (
    <View
      style={[style, cell.isMarked && styles.marked, cell.isEmpty && styles.emptyCell]}
      accessible
      accessibilityLabel={cellLabel(cell)}>
      {dayName && (
        <AppText variant="label" tone="textMuted" {...ONE_LINE}>
          {dayName}
        </AppText>
      )}
      <AppText
        variant={cell.isMarked ? 'bodyStrong' : 'body'}
        tone={cell.isMarked ? 'alertStrong' : 'takenStrong'}
        {...ONE_LINE}>
        {countText(cell)}
      </AppText>
    </View>
  );
}

type GridProps = { at: (weekday: number, period: PeriodOfDay) => GridCell | undefined };

/** Wide cards (159 desktop): period names beside seven day columns. */
function Table({ at }: GridProps) {
  return (
    <View style={styles.grid} testID="period-grid">
      <View style={styles.row}>
        <View style={styles.rowHead} />
        {SHORT_WEEKDAYS.map((name) => (
          <AppText key={name} variant="label" tone="textMuted" style={styles.head}>
            {name}
          </AppText>
        ))}
      </View>
      {PERIODS.map((p) => (
        <View key={p.period} style={styles.row}>
          <AppText variant="label" style={styles.rowHead}>{p.label}</AppText>
          {SHORT_WEEKDAYS.map((name, weekday) => {
            const cell = at(weekday, p.period);
            return cell ? <Cell key={name} cell={cell} style={styles.cell} /> : null;
          })}
        </View>
      ))}
    </View>
  );
}

/** Phones and large text (F9): each period's full name above its own row of days. */
function Stacked({ at, width, longest }: GridProps & { width: number; longest: number }) {
  const { combined } = useTextScale();
  // Wide enough for the longest count ("10/12"), so it is never cut; the days wrap instead.
  const minCell = Math.max(MIN_CELL, longest * CHAR_WIDTH + CELL_EDGES);
  const perRow = cellsPerRow(width, minCell * combined, GAP, DAYS);
  const lines = Array.from({ length: Math.ceil(DAYS / perRow) }, (_, i) =>
    Array.from({ length: perRow }, (_, j) => i * perRow + j),
  );
  return (
    <View style={styles.stacked} testID="period-grid-stacked">
      {PERIODS.map((p) => (
        <View key={p.period} style={styles.grid}>
          <AppText variant="label">{p.label}</AppText>
          {lines.map((line) => (
            <View key={line[0]} style={styles.row}>
              {line.map((weekday) => {
                const cell = weekday < DAYS ? at(weekday, p.period) : undefined;
                // An empty slot keeps the last line's cells the same width as the others.
                if (!cell) return <View key={weekday} style={styles.spacer} />;
                return <Cell key={weekday} cell={cell} dayName={TINY_WEEKDAYS[weekday]} style={styles.stackedCell} />;
              })}
            </View>
          ))}
        </View>
      ))}
    </View>
  );
}

type PeriodGridProps = {
  /** 21 cells: day by day, morning / afternoon / evening (gridCells). */
  cells: readonly GridCell[];
};

/**
 * By time of day (159, 180): "taken/due" per part of the day; a not-confirmed dose marks the
 * cell. The layout follows the card's own width and the text size, so no name breaks mid-word.
 */
export function PeriodGrid({ cells }: PeriodGridProps) {
  const card = useCardWidth();
  const longest = Math.max(0, ...cells.map((cell) => countText(cell).length));
  const at = (weekday: number, period: PeriodOfDay) =>
    cells.find((c) => c.weekday === weekday && c.period === period);
  return (
    <View onLayout={card.onLayout} testID="period-grid-frame">
      {periodGridLayout(card.effective) === 'table' ? (
        <Table at={at} />
      ) : (
        <Stacked at={at} width={card.width} longest={longest} />
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  grid: { gap: GAP },
  stacked: { gap: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: GAP },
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
  stackedCell: {
    flex: 1,
    minWidth: 0,
    paddingVertical: spacing.xs,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.sm,
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: c.takenSoft,
  },
  spacer: { flex: 1 },
  marked: { backgroundColor: c.alertSoft, borderColor: c.alertBorder },
  emptyCell: { backgroundColor: c.surfaceMuted },
});

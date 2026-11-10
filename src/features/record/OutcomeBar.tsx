import { StyleSheet, View } from 'react-native';

import type { DoseOutcome, OutcomeCounts } from '@/data/record-types';
import { OUTCOME_ORDER, outcomeBarLabel } from '@/domain/record-copy';
import { palette, radii, type ColorName } from '@/theme';

/** Segment colours. Colour is never the only signal: the text list and the legend always render. */
export const OUTCOME_COLOURS: Readonly<Record<DoseOutcome, ColorName>> = {
  onTime: 'takenStrong',
  late: 'lateBorder',
  skipped: 'skippedStrong',
  notConfirmed: 'alertBorder',
};

type OutcomeBarProps = {
  name: string;
  counts: OutcomeCounts;
};

const HEIGHT = 10;
const GAP = 2;

/** A stacked bar of plain Views (no SVG, D-chart decision), with its numbers as the label. */
export function OutcomeBar({ name, counts }: OutcomeBarProps) {
  const shown = OUTCOME_ORDER.filter((o) => counts[o] > 0);
  return (
    <View
      style={[styles.track, shown.length === 0 && styles.empty]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={outcomeBarLabel(name, counts)}>
      {shown.map((o) => (
        <View key={o} style={[styles.segment, segmentStyles[o], { flexGrow: counts[o] }]} />
      ))}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    gap: GAP,
    height: HEIGHT,
    borderRadius: radii.sm,
    overflow: 'hidden',
    backgroundColor: c.surface,
  },
  empty: { backgroundColor: c.surfaceMuted },
  segment: { flexBasis: 0, height: HEIGHT },
});

const segmentStyles = StyleSheet.create({
  onTime: { backgroundColor: c[OUTCOME_COLOURS.onTime] },
  late: { backgroundColor: c[OUTCOME_COLOURS.late] },
  skipped: { backgroundColor: c[OUTCOME_COLOURS.skipped] },
  notConfirmed: { backgroundColor: c[OUTCOME_COLOURS.notConfirmed] },
});

import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { DoseOutcome, OutcomeCounts } from '@/data/record-types';
import { OUTCOME_LABELS, OUTCOME_ORDER, outcomeLines } from '@/domain/record-copy';
import { palette, spacing } from '@/theme';

import { OUTCOME_COLOURS } from './OutcomeBar';

const DOT = 10;

function Dot({ outcome }: { outcome: DoseOutcome }) {
  return <View style={[styles.dot, dotStyles[outcome]]} />;
}

/** "● Taken ● Confirmed late ● Skipped on purpose ● Not confirmed". */
export function OutcomeLegend() {
  return (
    <View style={styles.legend}>
      {OUTCOME_ORDER.map((o) => (
        <View key={o} style={styles.item}>
          <Dot outcome={o} />
          <AppText tone="textMuted">{OUTCOME_LABELS[o]}</AppText>
        </View>
      ))}
    </View>
  );
}

/** The non-zero lines as text: "Taken: 13 doses", "Not confirmed: 1 dose". */
export function OutcomeList({ counts }: { counts: OutcomeCounts }) {
  return (
    <View style={styles.list}>
      {outcomeLines(counts).map((line) => (
        <View key={line.outcome} style={styles.item}>
          <Dot outcome={line.outcome} />
          <AppText>{line.text}</AppText>
        </View>
      ))}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  legend: { flexDirection: 'row', flexWrap: 'wrap', columnGap: spacing.lg, rowGap: spacing.xs },
  list: { gap: spacing.xs },
  item: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2 },
});

const dotStyles = StyleSheet.create({
  onTime: { backgroundColor: c[OUTCOME_COLOURS.onTime] },
  late: { backgroundColor: c[OUTCOME_COLOURS.late] },
  skipped: { backgroundColor: c[OUTCOME_COLOURS.skipped] },
  notConfirmed: { backgroundColor: c[OUTCOME_COLOURS.notConfirmed] },
});

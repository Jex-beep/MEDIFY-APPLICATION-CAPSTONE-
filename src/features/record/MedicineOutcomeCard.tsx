import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { MedicineCounts } from '@/data/record-types';
import { percentText } from '@/domain/record-copy';
import { onTimePercent } from '@/domain/record-outcome';
import { elevation, palette, radii, spacing } from '@/theme';

import { OutcomeBar } from './OutcomeBar';
import { OutcomeList } from './OutcomeLegend';

/** One medicine (157): name and on-time %, the bar, and the non-zero counts as text. */
export function MedicineOutcomeCard({ medicine }: { medicine: MedicineCounts }) {
  return (
    <View style={styles.card}>
      <View style={styles.header}>
        <AppText variant="heading" style={styles.name}>
          {medicine.name}
        </AppText>
        <AppText variant="heading" tone="takenStrong" accessibilityLabel={`${percentText(onTimePercent(medicine))} on time`}>
          {percentText(onTimePercent(medicine))}
        </AppText>
      </View>
      <OutcomeBar name={medicine.name} counts={medicine} />
      <OutcomeList counts={medicine} />
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  header: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing.md },
  name: { flex: 1 },
});

import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { Medicine } from '@/data/types';
import { palette, radii, spacing } from '@/theme';

import { MedicineCard } from './MedicineCard';

type MedicineListProps = {
  medicines: readonly Medicine[];
  now: Date;
  isWide: boolean;
  isVisibleToCompanion: boolean;
  pendingId: string | null;
  onEdit: (medicine: Medicine) => void;
  onStop: (medicine: Medicine) => void;
  onStart: (medicine: Medicine) => void;
};

/** Active medicines, then "Stopped medicines" (the repository returns them in that order). */
export function MedicineList({ medicines, pendingId, ...cardProps }: MedicineListProps) {
  const firstStopped = medicines.findIndex((m) => m.stoppedAt !== null);
  return (
    <View style={styles.list}>
      {medicines.map((medicine, index) => (
        <View key={medicine.id} style={styles.item}>
          {index === firstStopped && (
            <AppText variant="title" accessibilityRole="header" style={styles.subheading}>
              Stopped medicines
            </AppText>
          )}
          <MedicineCard
            {...cardProps}
            medicine={medicine}
            isPending={pendingId === medicine.id}
          />
        </View>
      ))}
    </View>
  );
}

/** No medicines yet. */
export function MedicinesEmpty({ onAdd }: { onAdd: () => void }) {
  return (
    <View style={styles.empty}>
      <AppText variant="heading" style={styles.center} accessibilityRole="header">
        You have not added any medicines yet.
      </AppText>
      <AppText tone="textMuted" style={styles.center}>
        Add each medicine you take, with how much and when, and Medify will build your Today list.
      </AppText>
      <Button label="Add a medicine" onPress={onAdd} />
    </View>
  );
}

const SKELETON_ROWS = ['one', 'two', 'three'] as const;
const SKELETON_HEIGHT = 120;

/** Grey blocks while the list loads. */
export function MedicinesSkeleton() {
  return (
    <View
      style={styles.list}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading your medicines">
      {SKELETON_ROWS.map((row) => (
        <View key={row} style={styles.block} />
      ))}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  list: { gap: spacing.lg },
  item: { gap: spacing.lg },
  subheading: { marginTop: spacing.md },
  empty: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  center: { textAlign: 'center' },
  block: { height: SKELETON_HEIGHT, borderRadius: radii.lg, backgroundColor: c.surfaceMuted },
});

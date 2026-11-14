import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';
import { undoableIntake } from '@/domain/as-needed';
import { AS_NEEDED_COPY, countLine, lastRecordedLine, undoAvailableLine } from '@/domain/as-needed-copy';
import { formatTime, keepUnitTogether } from '@/lib/format';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { mealChipLabel } from '../dose-copy';

type AsNeededCardProps = {
  medicine: AsNeededMedicine;
  now: Date;
  /** The medicine being recorded, or the intake being undone (from useAsNeeded). */
  pendingId: string | null;
  onRecord: (medicine: AsNeededMedicine) => void;
  onUndo: (intake: AsNeededIntake) => void;
};

const ICON_SIZE = 18;

/** "500 mg tablet" (number and unit never split across lines). */
export function asNeededStrength(medicine: AsNeededMedicine): string {
  const form = medicine.form.trim().toLowerCase();
  const dosage = keepUnitTogether(medicine.dosage);
  return form ? `${dosage} ${form}` : dosage;
}

function UndoRow({ medicine, intake, isBusy, onUndo }: {
  medicine: AsNeededMedicine;
  intake: AsNeededIntake;
  isBusy: boolean;
  onUndo: (intake: AsNeededIntake) => void;
}) {
  const motion = useMotion();
  return (
    <Animated.View entering={motion.fadeIn} style={styles.undoRow}>
      <Button
        variant="ghost"
        label={AS_NEEDED_COPY.undo}
        accessibilityLabel={`Undo ${medicine.name}, recorded at ${formatTime(intake.takenAt)}`}
        onPress={() => onUndo(intake)}
        isBusy={isBusy}
        icon={
          <SymbolView
            name={{ ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' }}
            size={ICON_SIZE}
            tintColor={palette.light.primary}
            fallback={null}
          />
        }
      />
      <AppText tone="textMuted">{undoAvailableLine(intake.undoUntil)}</AppText>
    </Animated.View>
  );
}

/** The "As needed" dose card (mockup 175), with the last record and Undo (it-9 D7, C68). */
export function AsNeededCard({ medicine, now, pendingId, onRecord, onUndo }: AsNeededCardProps) {
  const motion = useMotion();
  const meal = mealChipLabel(medicine.mealRelation);
  const strength = asNeededStrength(medicine);
  const count = countLine(medicine.todayIntakes.length);
  const undoable = undoableIntake(medicine, now);
  return (
    <Animated.View layout={motion.layout} style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <AppText variant="heading">{medicine.name}</AppText>
          <AppText tone="textMuted">{strength}</AppText>
        </View>
        <AppText tone="textMuted">{AS_NEEDED_COPY.statusLabel}</AppText>
      </View>
      {meal && <Chip label={meal} tone="neutral" isOutlined />}
      <View>
        <AppText>{lastRecordedLine(medicine.lastTakenAt, now)}</AppText>
        {count && <AppText tone="textMuted">{count}</AppText>}
      </View>
      {undoable && (
        <UndoRow
          medicine={medicine}
          intake={undoable}
          isBusy={pendingId === undoable.id}
          onUndo={onUndo}
        />
      )}
      <Button
        label={AS_NEEDED_COPY.record}
        accessibilityLabel={`Record a dose of ${medicine.name} ${strength}`}
        onPress={() => onRecord(medicine)}
        isBusy={pendingId === medicine.medicationId}
      />
      <AppText tone="textMuted">{AS_NEEDED_COPY.recordHint}</AppText>
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.md,
  },
  titleBlock: { flexShrink: 1 },
  undoRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
});

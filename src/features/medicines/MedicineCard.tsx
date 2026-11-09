import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { Medicine } from '@/data/types';
import { medicineSummary, priorityLabel } from '@/domain/medicine-summary';
import { elevation, palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { currentPriority, PRIORITY_TONE, strengthText } from './medicine-copy';

type MedicineCardProps = {
  medicine: Medicine;
  now: Date;
  isWide: boolean;
  isVisibleToCompanion: boolean;
  isPending: boolean;
  onEdit: (medicine: Medicine) => void;
  onStop: (medicine: Medicine) => void;
  onStart: (medicine: Medicine) => void;
};

/** One medicine in the list (151, 176): name, amount and schedule, chips, and actions. */
export function MedicineCard({
  medicine,
  now,
  isWide,
  isVisibleToCompanion,
  isPending,
  onEdit,
  onStop,
  onStart,
}: MedicineCardProps) {
  const motion = useMotion();
  const isStopped = medicine.stoppedAt !== null;
  const priority = currentPriority(medicine, now);
  const { name } = medicine;
  const textTone = isStopped ? 'textMuted' : 'text';

  const edit = (
    <Button
      variant="secondary"
      label="Edit"
      accessibilityLabel={`Edit ${name}`}
      onPress={() => onEdit(medicine)}
      isDisabled={isPending}
    />
  );
  const toggle = isStopped ? (
    <Button
      variant="secondary"
      label="Start again"
      accessibilityLabel={`Start taking ${name} again`}
      onPress={() => onStart(medicine)}
      isBusy={isPending}
    />
  ) : (
    <Button
      variant="danger-outline"
      label="Stop taking this"
      accessibilityLabel={`Stop taking ${name}`}
      onPress={() => onStop(medicine)}
      isDisabled={isPending}
    />
  );

  return (
    <Animated.View
      entering={motion.listEnter}
      exiting={motion.listExit}
      layout={motion.layout}
      accessible={false}
      style={[styles.card, isStopped && styles.stopped, isWide && styles.cardWide]}>
      <View style={styles.body}>
        <AppText variant="heading" tone={textTone} accessibilityRole="header">
          {name}
        </AppText>
        <AppText tone={isStopped ? 'textMuted' : 'text'}>
          {strengthText(medicine)} · {medicineSummary(medicine, now)}
        </AppText>
        <View style={styles.chips}>
          <Chip label={priorityLabel(priority)} tone={PRIORITY_TONE[priority]} />
          {isVisibleToCompanion && <Chip label="Visible to your companion" tone="taken" />}
          {isStopped && <Chip label="Stopped" tone="neutral" isOutlined />}
        </View>
      </View>
      <View style={[styles.actions, isWide && styles.actionsWide]}>
        {isWide ? toggle : edit}
        {isWide ? edit : toggle}
      </View>
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  cardWide: { flexDirection: 'row', alignItems: 'center' },
  stopped: { backgroundColor: c.headerBg },
  body: { flex: 1, gap: spacing.xs },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  actionsWide: { justifyContent: 'flex-end' },
});

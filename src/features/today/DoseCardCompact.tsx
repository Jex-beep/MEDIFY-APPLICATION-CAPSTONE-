import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { DoseView } from '@/data/types';
import { OFFLINE_COPY, pendingLine } from '@/domain/offline-copy';
import { WaitingChip } from '@/features/offline/WaitingChip';
import { formatTime } from '@/lib/format';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import type { DoseActions } from './dose-actions';
import {
  actionLabel,
  canConfirmLate,
  compactChip,
  lateLabel,
  lateWaitText,
  strength,
} from './dose-copy';

type DoseCardCompactProps = {
  dose: DoseView;
  actions: DoseActions;
};

function CompactActions({ dose, actions }: DoseCardCompactProps) {
  const isPending = actions.pendingId === dose.id;
  if (dose.state === 'due') {
    return (
      <View style={styles.buttonRow}>
        <Button
          label="I took this"
          accessibilityLabel={actionLabel('I took', dose)}
          onPress={() => actions.onTake(dose)}
          isDisabled={isPending}
          style={styles.flex}
        />
        <Button
          variant="secondary"
          label="Skip"
          accessibilityLabel={actionLabel('Skip', dose)}
          onPress={() => actions.onSkip(dose)}
          isDisabled={isPending}
          style={styles.flex}
        />
      </View>
    );
  }
  if (canConfirmLate(dose, actions.now)) {
    return (
      <Button
        variant="secondary"
        label="I took this late"
        accessibilityLabel={lateLabel(dose)}
        onPress={() => actions.onTake(dose)}
        isDisabled={isPending}
      />
    );
  }
  const wait = lateWaitText(dose, actions.now);
  if (wait) return <AppText tone="textMuted">{wait}</AppText>;
  // A waiting confirmation already sent once: Undo has to wait for Medify's answer (it-11 D7).
  if (dose.state === 'loggedRecently' && dose.pendingSync && !dose.pendingSync.canUndo) {
    return <AppText tone="textMuted">{OFFLINE_COPY.syncPending}</AppText>;
  }
  if (dose.state === 'loggedRecently') {
    const logged = dose.loggedAt ? formatTime(dose.loggedAt) : '';
    return (
      <View style={styles.undo}>
        <Button
          variant="ghost"
          label="Undo"
          accessibilityLabel={`Undo ${dose.medication.name}, logged at ${logged}`}
          onPress={() => actions.onUndo(dose)}
          isBusy={isPending}
        />
      </View>
    );
  }
  return null;
}

/** Compact dose card for the overview (148, 171). */
export function DoseCardCompact({ dose, actions }: DoseCardCompactProps) {
  const motion = useMotion();
  const chip = compactChip(dose);
  return (
    <Animated.View
      layout={motion.layout}
      accessible={false}
      style={[styles.card, dose.state === 'due' && styles.due, actions.highlightedId === dose.id && styles.highlighted]}>
      <View style={styles.top}>
        <View style={styles.text}>
          <AppText variant="bodyStrong">{dose.medication.name}</AppText>
          <AppText tone="textMuted">
            {strength(dose)} · due {formatTime(dose.scheduledAt)}
          </AppText>
        </View>
        {/* Waiting to sync is never shown as "Taken" (it-11 Step 9). */}
        {dose.pendingSync ? <WaitingChip /> : <Chip label={chip.label} tone={chip.tone} />}
      </View>
      {dose.pendingSync && <AppText tone="lateStrong">{pendingLine(dose.pendingSync)}</AppText>}
      <Animated.View key={`${dose.state}-${dose.pendingSync ? 'waiting' : 'saved'}`} entering={motion.fadeIn}>
        <CompactActions dose={dose} actions={actions} />
      </Animated.View>
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  due: { borderWidth: 2, borderColor: c.primary },
  /** The dose a spoken name opened (184): the green outline while its prompt is open. */
  highlighted: { borderWidth: 2, borderColor: c.primary, boxShadow: `0px 0px 0px 2px ${c.takenBorder}` },
  top: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 160 },
  buttonRow: { flexDirection: 'row', gap: spacing.sm },
  flex: { flex: 1 },
  undo: { alignSelf: 'flex-start' },
});

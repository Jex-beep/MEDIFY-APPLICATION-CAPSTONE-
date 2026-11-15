import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Chip } from '@/components/ui/Chip';
import type { DoseCardState, DoseView } from '@/data/types';
import { formatTime } from '@/lib/format';
import { elevation, palette, radii, spacing, type ColorName } from '@/theme';
import { useMotion } from '@/theme/motion';

import type { DoseActions } from './dose-actions';
import { mealChipLabel, strength } from './dose-copy';
import { DoseStateBody } from './DoseStateBody';

type DoseCardProps = {
  dose: DoseView;
  actions: DoseActions;
};

const TIME_TONE: Readonly<Partial<Record<DoseCardState, ColorName>>> = {
  due: 'primary',
  notConfirmed: 'alertStrong',
  confirmedLate: 'lateStrong',
};

function timeLabel(dose: DoseView): string {
  const time = formatTime(dose.scheduledAt);
  return dose.state === 'notConfirmed' || dose.state === 'confirmedLate'
    ? `Scheduled at ${time}`
    : time;
}

/** Detailed dose card (149, 170, 175). The state body cross-fades when the state changes. */
export function DoseCard({ dose, actions }: DoseCardProps) {
  const motion = useMotion();
  const meal = mealChipLabel(dose.mealRelation);
  const timeTone = TIME_TONE[dose.state] ?? 'textMuted';
  return (
    <Animated.View
      layout={motion.layout}
      accessible={false}
      style={[
        styles.card,
        dose.pendingSync ? styles.pending : stateStyles[dose.state],
        actions.highlightedId === dose.id && styles.highlighted,
      ]}>
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <AppText variant="heading">{dose.medication.name}</AppText>
          <AppText tone="textMuted">{strength(dose)}</AppText>
        </View>
        <AppText variant={dose.state === 'due' ? 'bodyStrong' : 'body'} tone={timeTone}>
          {timeLabel(dose)}
        </AppText>
      </View>
      {meal && <Chip label={meal} tone="neutral" isOutlined />}
      {/* Keyed on the sync state too, so the body fades when a waiting dose is saved (it-11). */}
      <Animated.View key={`${dose.state}-${dose.pendingSync ? 'waiting' : 'saved'}`} entering={motion.fadeIn}>
        <DoseStateBody dose={dose} actions={actions} />
      </Animated.View>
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
  /** Only on this phone: never the green "taken" card (it-11 Step 9). */
  pending: { backgroundColor: c.lateSoft, borderColor: c.lateBorder, borderWidth: 2 },
  /** The dose a spoken name opened (184): the green outline while its prompt is open. */
  highlighted: { borderColor: c.primary, borderWidth: 2, boxShadow: `0px 0px 0px 2px ${c.takenBorder}` },
});

const stateStyles = StyleSheet.create({
  notYetOpen: { borderStyle: 'dashed', backgroundColor: c.background },
  due: { boxShadow: elevation.card },
  guardBlocked: { backgroundColor: c.surface },
  loggedRecently: { backgroundColor: c.takenSoft, borderColor: c.takenBorder, borderWidth: 2 },
  confirmed: { backgroundColor: c.surface },
  skipped: { backgroundColor: c.surfaceMuted },
  notConfirmed: { backgroundColor: c.alertSoft, borderColor: c.alertBorder, borderWidth: 2 },
  confirmedLate: { backgroundColor: c.lateSoft, borderColor: c.lateBorder, borderWidth: 2 },
});

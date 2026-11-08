import { useEffect, useRef } from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { PressableScale } from '@/components/ui/PressableScale';
import { elevation, motionTokens, palette, radii, spacing, type ColorName } from '@/theme';
import { useMotion } from '@/theme/motion';

export type CounterTone = 'toTake' | 'taken' | 'alert';

type CounterPillProps = {
  count: number;
  label: string;
  /** Lower-case phrase for screen readers, e.g. "still to take". */
  spokenLabel: string;
  tone: CounterTone;
  isSelected: boolean;
  isWide: boolean;
  onPress: () => void;
};

const STRONG: Readonly<Record<CounterTone, ColorName>> = {
  toTake: 'toTakeStrong',
  taken: 'takenStrong',
  alert: 'alertStrong',
};

const PULSE_SCALE = 1.08;
const MIN_HEIGHT = 64;

/** One status counter. The number pulses when it changes (not with reduced motion). */
export function CounterPill({
  count,
  label,
  spokenLabel,
  tone,
  isSelected,
  isWide,
  onPress,
}: CounterPillProps) {
  const motion = useMotion();
  const scale = useSharedValue(1);
  const previous = useRef(count);
  const numberStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  useEffect(() => {
    if (previous.current === count) return;
    previous.current = count;
    if (motion.reduce) return;
    const half = motionTokens.base / 2;
    scale.set(
      withSequence(withTiming(PULSE_SCALE, { duration: half }), withTiming(1, { duration: half })),
    );
  }, [count, motion.reduce, scale]);

  // Mobile pills are always tinted; wide segments are tinted only when selected (148).
  const isTinted = !isWide || isSelected;
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={`${count} ${spokenLabel}. Show these doses.`}
      accessibilityState={{ selected: isSelected }}
      onPress={onPress}
      style={[
        styles.pill,
        isWide && styles.wide,
        isTinted && softStyles[tone],
        isSelected && [styles.selected, strongBorders[tone]],
      ]}>
      <Animated.View style={numberStyle}>
        <AppText variant="counter" tone={STRONG[tone]}>
          {count}
        </AppText>
      </Animated.View>
      <AppText variant="label" tone="text" style={styles.label}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  pill: {
    flex: 1,
    minHeight: MIN_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  wide: { borderRadius: radii.pill },
  selected: { boxShadow: elevation.card },
  label: { textAlign: 'center' },
});

const softStyles = StyleSheet.create({
  toTake: { backgroundColor: c.toTakeSoft },
  taken: { backgroundColor: c.takenSoft },
  alert: { backgroundColor: c.alertSoft },
});

const strongBorders = StyleSheet.create({
  toTake: { borderColor: c.toTakeStrong },
  taken: { borderColor: c.takenStrong },
  alert: { borderColor: c.alertStrong },
});

import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { REMINDER_COPY } from '@/domain/reminder-copy';
import { devicePrefs, type DevicePrefPort } from '@/lib/device-prefs';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

const HIDDEN_KEY = 'medify.reminders.exactCardHidden';
const HIDDEN = '1';

type ExactAlarmCardProps = {
  onAllow: () => void;
  /** Injected in tests; the device store otherwise. */
  prefs?: DevicePrefPort;
};

/**
 * "Let reminders ring on time" on Today (it-19 D2, F1): reminders are on, but the phone does not
 * let Medify set exact alarms, so a reminder may come minutes late. The parent decides when it
 * applies; this card adds "Not now", remembered on this device. My Account keeps the same line.
 * Hidden until the device answers, so it never flashes on a phone that dismissed it.
 */
export function ExactAlarmCard({ onAllow, prefs = devicePrefs }: ExactAlarmCardProps) {
  const motion = useMotion();
  const [isHidden, setIsHidden] = useState(true);

  useEffect(() => {
    let isCurrent = true;
    prefs
      .read(HIDDEN_KEY)
      .then((value) => {
        if (isCurrent) setIsHidden(value === HIDDEN);
      })
      .catch(() => {
        if (isCurrent) setIsHidden(false);
      });
    return () => {
      isCurrent = false;
    };
  }, [prefs]);

  if (isHidden) return null;

  const hide = () => {
    setIsHidden(true);
    // Not remembered if the store fails: the card comes back next time, which is safe.
    prefs.write(HIDDEN_KEY, HIDDEN).catch(() => undefined);
  };

  return (
    <Animated.View entering={motion.fadeIn} style={styles.card}>
      <View style={styles.text}>
        <AppText variant="bodyStrong" accessibilityRole="header">
          {REMINDER_COPY.exactTitle}
        </AppText>
        <AppText>{REMINDER_COPY.exactBody}</AppText>
      </View>
      <View style={styles.actions}>
        <Button label={REMINDER_COPY.exactAllow} onPress={onAllow} />
        <Button variant="ghost" label={REMINDER_COPY.notNow} onPress={hide} />
      </View>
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
    borderColor: c.infoStrong,
    backgroundColor: c.infoSoft,
  },
  text: { gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

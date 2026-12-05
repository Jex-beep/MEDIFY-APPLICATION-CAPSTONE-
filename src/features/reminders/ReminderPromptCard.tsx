import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { REMINDER_COPY } from '@/domain/reminder-copy';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { ExactAlarmCard } from './ExactAlarmCard';
import { OpenSettingsButton } from './OpenSettingsButton';
import { useReminders } from './use-reminders';

type ReminderPromptCardProps = {
  /** The account has at least one scheduled dose today. */
  hasDoses: boolean;
};

/**
 * "Turn on dose reminders?" on Today (it-10 D6): asked at a sensible moment, once there is a
 * scheduled dose, never at launch. "Not now" hides it for this app session (My Account still
 * offers the switch). If the phone refuses for good, or takes the permission away from reminders
 * the person turned on, explains how to allow it in settings. Once on, asks for exact alarms
 * when the phone would otherwise delay reminders (it-19 D2).
 */
export function ReminderPromptCard({ hasDoses }: ReminderPromptCardProps) {
  const { status, isBusy, isWanted, exactAlarms, turnOn, allowExactAlarms } = useReminders();
  const motion = useMotion();
  const [isDismissed, setIsDismissed] = useState(false);
  const [wasRefused, setWasRefused] = useState(false);

  // Refused just now, or reminders the person turned on have stopped because the phone took the
  // permission away. A phone that is blocked but was never asked for reminders shows nothing.
  const isBlockedAfterAsking = status === 'blocked' && (wasRefused || isWanted) && hasDoses;
  const isAsking = status === 'ask' && hasDoses;
  if (status === 'on' && exactAlarms === 'notAllowed' && hasDoses) {
    return <ExactAlarmCard onAllow={() => void allowExactAlarms()} />;
  }
  if (isDismissed || (!isAsking && !isBlockedAfterAsking)) return null;

  const handleTurnOn = async () => {
    const next = await turnOn();
    if (next === 'blocked') setWasRefused(true);
  };
  const notNow = (
    <Button variant="ghost" label={REMINDER_COPY.notNow} onPress={() => setIsDismissed(true)} />
  );

  return (
    <Animated.View entering={motion.fadeIn} style={styles.card}>
      {isBlockedAfterAsking ? (
        <>
          <View role="alert" style={styles.text}>
            <AppText variant="bodyStrong">{REMINDER_COPY.blockedTitle}</AppText>
            <AppText>{REMINDER_COPY.blockedBody}</AppText>
          </View>
          <OpenSettingsButton />
          <View style={styles.actions}>{notNow}</View>
        </>
      ) : (
        <>
          <View style={styles.text}>
            <AppText variant="bodyStrong" accessibilityRole="header">
              {REMINDER_COPY.promptTitle}
            </AppText>
            <AppText>{REMINDER_COPY.promptBody}</AppText>
          </View>
          <View style={styles.actions}>
            <Button label={REMINDER_COPY.turnOn} isBusy={isBusy} onPress={() => void handleTurnOn()} />
            {notNow}
          </View>
        </>
      )}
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

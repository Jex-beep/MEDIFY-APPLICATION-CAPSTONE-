import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { addDays, daysBetween, fromDayKey, isValidDayKey, toDayKey } from '@/lib/dates';
import { formatLongDate } from '@/lib/format';
import { palette, radii, spacing } from '@/theme';

import { AppText } from './AppText';
import { Button } from './Button';

type DateStepperProps = {
  label: string;
  /** "yyyy-mm-dd" */
  value: string;
  onChange: (value: string) => void;
  today: Date;
  error?: string | null;
  /** Earliest day, in days from `today` (default -90). */
  minDays?: number;
  /** Latest day, in days from `today` (default 365). */
  maxDays?: number;
};

/** Allowed range around today (D7). */
const MIN_DAYS = -90;
const MAX_DAYS = 365;

/**
 * Picks a day without a native picker (D7): the long date, with "Earlier day", "Later day"
 * and "Today". Each change is announced for screen readers.
 */
export function DateStepper({
  label,
  value,
  onChange,
  today,
  error,
  minDays = MIN_DAYS,
  maxDays = MAX_DAYS,
}: DateStepperProps) {
  const date = isValidDayKey(value) ? fromDayKey(value) : today;
  const offset = daysBetween(today, date);
  const move = (next: Date) => {
    const key = toDayKey(next);
    onChange(key);
    AccessibilityInfo.announceForAccessibility(`${label}: ${formatLongDate(next)}`);
  };
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      <View style={[styles.value, error ? styles.valueError : null]}>
        <AppText variant="bodyStrong" accessibilityLiveRegion="polite">
          {formatLongDate(date)}
        </AppText>
      </View>
      <View style={styles.buttons}>
        <Button
          variant="secondary"
          label="Earlier day"
          accessibilityLabel={`${label}: earlier day`}
          isDisabled={offset <= minDays}
          onPress={() => move(addDays(date, -1))}
        />
        <Button
          variant="secondary"
          label="Later day"
          accessibilityLabel={`${label}: later day`}
          isDisabled={offset >= maxDays}
          onPress={() => move(addDays(date, 1))}
        />
        <Button
          variant="ghost"
          label="Today"
          accessibilityLabel={`${label}: today`}
          isDisabled={offset === 0}
          onPress={() => move(today)}
        />
      </View>
      {error && (
        <AppText tone="alertStrong" variant="bodyStrong" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  value: {
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  valueError: { borderColor: c.alertBorder, borderWidth: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

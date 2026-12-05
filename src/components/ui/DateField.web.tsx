import { useId, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { clampDay, DEFAULT_DAY_BOUNDS } from '@/domain/date-range-input';
import { fromDayKey } from '@/lib/dates';
import { formatLongDate } from '@/lib/format';
import { fontFamilies, palette, radii, scaledType, spacing, touch, useTextScale } from '@/theme';

import { AppText } from './AppText';
import { dateFieldBounds, type DateFieldProps } from './date-field-bounds';
import { FieldError } from './FieldError';

export type { DateFieldProps } from './date-field-bounds';

const c = palette.light;

/**
 * The web's own date input (it-19 D7): the browser shows its calendar, limited by `min`/`max`.
 * Styled like TextField, named by the visible label.
 */
export function DateField({
  label,
  value,
  onChange,
  today,
  error,
  minDays = DEFAULT_DAY_BOUNDS.minDays,
  maxDays = DEFAULT_DAY_BOUNDS.maxDays,
  minValue,
}: DateFieldProps) {
  const id = useId();
  const { size } = useTextScale();
  const [isFocused, setIsFocused] = useState(false);
  const bounds = dateFieldBounds(today, minDays, maxDays, minValue);
  const change = (raw: string) => {
    const key = clampDay(raw, bounds);
    if (!key || key === value) return;
    onChange(key);
    AccessibilityInfo.announceForAccessibility(`${label}: ${formatLongDate(fromDayKey(key))}`);
  };
  const border = error ? { borderColor: c.alertBorder, borderWidth: 2 } : null;
  const focus = isFocused ? { borderColor: c.focusRing, borderWidth: 2 } : null;
  return (
    <View style={styles.field}>
      <AppText variant="label" nativeID={`${id}-label`}>
        {label}
      </AppText>
      <input
        type="date"
        aria-labelledby={`${id}-label`}
        aria-invalid={Boolean(error)}
        value={value}
        min={bounds.min}
        max={bounds.max}
        onChange={(event) => change(event.target.value)}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        style={{ ...INPUT, fontSize: scaledType('body', size).fontSize, ...border, ...focus }}
      />
      {error && <FieldError message={error} />}
    </View>
  );
}

const INPUT = {
  boxSizing: 'border-box',
  width: '100%',
  minHeight: touch.min,
  marginTop: spacing.xs,
  paddingLeft: spacing.md,
  paddingRight: spacing.md,
  borderRadius: radii.md,
  borderWidth: 1,
  borderStyle: 'solid',
  borderColor: c.controlBorder,
  backgroundColor: c.surface,
  color: c.text,
  fontFamily: fontFamilies.regular,
  outline: 'none',
} as const;

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
});

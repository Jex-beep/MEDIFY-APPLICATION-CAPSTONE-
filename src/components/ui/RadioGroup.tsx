import type { Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { palette, radii, spacing, touch } from '@/theme';

import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export interface RadioOption<T extends string> {
  value: T;
  label: string;
  description?: string;
}

type RadioGroupProps<T extends string> = {
  label?: string;
  hint?: string;
  options: readonly RadioOption<T>[];
  value: T | null;
  onChange: (value: T) => void;
  error?: string | null;
  /** Ref to the first option, so the form can move focus here on an error. */
  ref?: Ref<HostInstance>;
};

const OUTER = 22;
const INNER = 12;

/** A labelled set of radio buttons. Each option announces role, label and checked state. */
export function RadioGroup<T extends string>({
  label,
  hint,
  options,
  value,
  onChange,
  error,
  ref,
}: RadioGroupProps<T>) {
  return (
    <View style={styles.group} accessibilityRole="radiogroup" aria-label={label}>
      {label && <AppText variant="label">{label}</AppText>}
      {hint && <AppText tone="textMuted">{hint}</AppText>}
      {options.map((option, index) => {
        const isChecked = option.value === value;
        return (
          <PressableScale
            key={option.value}
            hostRef={index === 0 ? ref : undefined}
            accessibilityRole="radio"
            accessibilityState={{ checked: isChecked }}
            accessibilityLabel={
              option.description ? `${option.label}. ${option.description}` : option.label
            }
            onPress={() => onChange(option.value)}
            style={styles.option}
            pressedStyle={styles.pressed}>
            <View style={[styles.outer, isChecked && styles.outerChecked]}>
              {isChecked && <View style={styles.inner} />}
            </View>
            <View style={styles.text}>
              <AppText variant="bodyStrong">{option.label}</AppText>
              {option.description && <AppText tone="textMuted">{option.description}</AppText>}
            </View>
          </PressableScale>
        );
      })}
      {error && (
        <AppText tone="alertStrong" variant="bodyStrong">
          {error}
        </AppText>
      )}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  group: { gap: spacing.xs },
  option: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    minHeight: touch.min,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  pressed: { backgroundColor: c.surfaceMuted },
  outer: {
    width: OUTER,
    height: OUTER,
    marginTop: 1,
    borderRadius: OUTER / 2,
    borderWidth: 2,
    borderColor: c.textMuted,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outerChecked: { borderColor: c.primary },
  inner: { width: INNER, height: INNER, borderRadius: INNER / 2, backgroundColor: c.primary },
  text: { flex: 1, gap: 2 },
});

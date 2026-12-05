import type { ReactNode, Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { palette, radii, spacing, touch } from '@/theme';

import { AppIcon, type AppIconName } from './AppIcon';
import { AppText } from './AppText';
import { FieldError } from './FieldError';
import { PressableScale } from './PressableScale';

type PickerFieldProps = {
  label: string;
  /** What the field shows, e.g. "8:00 pm" or "Monday, 21 September 2026". */
  valueText: string;
  icon: AppIconName;
  /** Spoken after the name, e.g. "Opens a clock to choose the time". */
  accessibilityHint: string;
  onOpen: () => void;
  hint?: string;
  error?: string | null;
  /** On the pressable box, so the form can move focus here after an error. */
  ref?: Ref<HostInstance>;
  /** The picker, while it is open. */
  children?: ReactNode;
};

const ICON_SIZE = 20;

/**
 * A field that opens a picker instead of taking typing (it-19 F6, F7). Styled like TextField:
 * label, optional hint, a 48 dp box with the value and an icon, and the inline error.
 */
export function PickerField({
  label,
  valueText,
  icon,
  accessibilityHint,
  onOpen,
  hint,
  error,
  ref,
  children,
}: PickerFieldProps) {
  return (
    <View style={styles.field}>
      <AppText variant="label">{label}</AppText>
      {hint && <AppText tone="textMuted">{hint}</AppText>}
      <PressableScale
        hostRef={ref}
        accessibilityRole="button"
        accessibilityLabel={error ? `${label}: ${valueText}. ${error}` : `${label}: ${valueText}`}
        accessibilityHint={accessibilityHint}
        aria-invalid={Boolean(error)}
        onPress={onOpen}
        style={[styles.box, error ? styles.boxError : null]}
        pressedStyle={styles.pressed}>
        <AppText style={styles.value}>{valueText}</AppText>
        <AppIcon name={icon} size={ICON_SIZE} tintColor={palette.light.textMuted} />
      </PressableScale>
      {error && <FieldError message={error} />}
      {children}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  field: { gap: spacing.xs },
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: touch.min,
    marginTop: spacing.xs,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.controlBorder,
    backgroundColor: c.surface,
    gap: spacing.sm,
  },
  boxError: { borderColor: c.alertBorder, borderWidth: 2 },
  pressed: { backgroundColor: c.surfaceMuted },
  value: { flex: 1 },
});

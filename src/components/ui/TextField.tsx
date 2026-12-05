import { useId, useState, type ReactNode, type Ref } from 'react';
import {
  StyleSheet,
  TextInput,
  View,
  type TextInputInstance,
  type TextInputProps,
} from 'react-native';

import { fontFamilies, maxMultiplier, palette, radii, scaledType, spacing, touch, useTextScale } from '@/theme';

import { AppText } from './AppText';
import { FieldError } from './FieldError';

export type TextFieldProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  hint?: string;
  error?: string | null;
  onBlur?: () => void;
  /** Decorative element at the end of the input, e.g. a clock icon. */
  trailing?: ReactNode;
  /** An interactive control at the end of the input, e.g. "Show password". Stays accessible. */
  action?: ReactNode;
  /** Red border without an inline message (the error is shown elsewhere, e.g. sign in). */
  isInvalid?: boolean;
  /** Spoken name when it should say more than the visible label (e.g. which medicine). */
  accessibilityLabel?: string;
  ref?: Ref<TextInputInstance>;
} & Pick<
  TextInputProps,
  | 'keyboardType'
  | 'autoCapitalize'
  | 'autoComplete'
  | 'autoCorrect'
  | 'inputMode'
  | 'returnKeyType'
  | 'placeholder'
  | 'secureTextEntry'
  | 'textContentType'
  | 'onSubmitEditing'
  | 'editable'
>;

/** Labelled text input with a hint and an inline error (alert icon, red border). */
export function TextField({
  label,
  value,
  onChangeText,
  hint,
  error,
  onBlur,
  trailing,
  action,
  isInvalid = false,
  accessibilityLabel,
  ref,
  ...inputProps
}: TextFieldProps) {
  const [isFocused, setIsFocused] = useState(false);
  const { size } = useTextScale();
  const id = useId();
  const name = accessibilityLabel ?? label;
  const spoken = error ? `${name}. ${error}` : name;
  return (
    <View style={styles.field}>
      <AppText variant="label" nativeID={`${id}-label`}>
        {label}
      </AppText>
      {hint && <AppText tone="textMuted">{hint}</AppText>}
      <View
        style={[
          styles.box,
          error || isInvalid ? styles.boxError : null,
          isFocused && styles.boxFocused,
          inputProps.editable === false && styles.boxReadOnly,
        ]}>
        <TextInput
          {...inputProps}
          ref={ref}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setIsFocused(true)}
          onBlur={() => {
            setIsFocused(false);
            onBlur?.();
          }}
          accessibilityLabel={spoken}
          accessibilityHint={hint}
          aria-invalid={Boolean(error) || isInvalid}
          placeholderTextColor={palette.light.textMuted}
          maxFontSizeMultiplier={maxMultiplier('body', size)}
          style={[styles.input, { fontSize: scaledType('body', size).fontSize }]}
        />
        {trailing && (
          <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
            {trailing}
          </View>
        )}
        {action}
      </View>
      {error && <FieldError message={error} />}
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
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.controlBorder,
    backgroundColor: c.surface,
    gap: spacing.sm,
  },
  boxError: { borderColor: c.alertBorder, borderWidth: 2 },
  boxFocused: { borderColor: c.focusRing, borderWidth: 2 },
  boxReadOnly: { backgroundColor: c.surfaceMuted },
  input: {
    flex: 1,
    minHeight: touch.min,
    paddingVertical: spacing.sm,
    color: c.text,
    fontFamily: fontFamilies.regular,
  },
});

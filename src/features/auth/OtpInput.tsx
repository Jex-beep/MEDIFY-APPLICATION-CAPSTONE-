import { useRef, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View, type TextInputInstance } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { fontFamilies, maxMultiplier, palette, radii, scaledType, spacing, touch, useTextScale } from '@/theme';

export const OTP_LENGTH = 6;

type OtpInputProps = {
  value: string;
  onChange: (digits: string) => void;
  error?: string | null;
};

/** Digits only, at most six. */
export function sanitizeOtp(text: string): string {
  return text.replace(/\D/g, '').slice(0, OTP_LENGTH);
}

/**
 * Six visible boxes driven by one TextInput (D13), so a screen reader hears one field with one
 * label, and SMS autofill (oneTimeCode / sms-otp) fills all six at once.
 */
export function OtpInput({ value, onChange, error }: OtpInputProps) {
  const input = useRef<TextInputInstance>(null);
  const [isFocused, setIsFocused] = useState(false);
  const { size } = useTextScale();
  const boxes = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? '');
  const activeIndex = Math.min(value.length, OTP_LENGTH - 1);
  return (
    <View style={styles.field}>
      <View>
        <Pressable
          onPress={() => input.current?.focus()}
          style={styles.row}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden>
          {boxes.map((digit, i) => (
            <View
              key={i}
              style={[
                styles.box,
                error ? styles.boxError : null,
                isFocused && i === activeIndex && styles.boxActive,
              ]}>
              <AppText variant="title">{digit}</AppText>
            </View>
          ))}
        </Pressable>
        <TextInput
          ref={input}
          value={value}
          onChangeText={(text) => onChange(sanitizeOtp(text))}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          keyboardType="number-pad"
          inputMode="numeric"
          textContentType="oneTimeCode"
          autoComplete="sms-otp"
          maxLength={OTP_LENGTH}
          accessibilityLabel={error ? `6-digit code. ${error}` : '6-digit code'}
          aria-invalid={Boolean(error)}
          caretHidden
          maxFontSizeMultiplier={maxMultiplier('body', size)}
          style={[styles.overlay, { fontSize: scaledType('body', size).fontSize }]}
        />
      </View>
      {error && (
        <AppText tone="alertStrong" accessibilityLiveRegion="polite">
          {error}
        </AppText>
      )}
    </View>
  );
}

const BOX_WIDTH = 48;
const BOX_HEIGHT = 56;
const c = palette.light;

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  row: { flexDirection: 'row', justifyContent: 'center', gap: spacing.sm, minHeight: touch.min },
  box: {
    width: BOX_WIDTH,
    // Narrower inside a dialog on a small phone (it-9 Change number), never wider.
    flexShrink: 1,
    height: BOX_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  boxActive: { borderColor: c.focusRing, borderWidth: 2 },
  boxError: { borderColor: c.alertBorder, borderWidth: 2 },
  // Covers the row so a tap anywhere focuses it; nearly transparent (fully transparent inputs
  // can be skipped by some browsers' autofill).
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: BOX_HEIGHT,
    opacity: 0.02,
    color: c.text,
    fontFamily: fontFamilies.regular,
  },
});

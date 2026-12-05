import type { ReactNode, Ref } from 'react';
import {
  ActivityIndicator,
  StyleSheet,
  View,
  type HostInstance,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { palette, radii, spacing, touch, type ColorName } from '@/theme';

import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

/** 'danger': an irreversible request, such as asking to delete the account (166 / 183). */
export type ButtonVariant = 'primary' | 'secondary' | 'danger' | 'danger-outline' | 'ghost';

type ButtonProps = {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  /** Full spoken label when the visible label is short (e.g. "I took Glimepiride 2 mg…"). */
  accessibilityLabel?: string;
  accessibilityHint?: string;
  isDisabled?: boolean;
  /** Shows a spinner and blocks presses while a request is in flight. */
  isBusy?: boolean;
  /** Optional leading element, e.g. an icon. */
  icon?: ReactNode;
  style?: StyleProp<ViewStyle>;
  /** Host ref, e.g. to move screen-reader focus here when a panel opens. */
  hostRef?: Ref<HostInstance>;
  /** A lower text size cap for the label (see AppText `maxScale`), e.g. in the header. */
  labelMaxScale?: number;
};

const LABEL_TONE: Readonly<Record<ButtonVariant, ColorName>> = {
  primary: 'onPrimary',
  secondary: 'text',
  danger: 'onPrimary',
  'danger-outline': 'alertStrong',
  ghost: 'primary',
};

const DISABLED_TONE: ColorName = 'textMuted';

export function Button({
  label,
  onPress,
  variant = 'primary',
  accessibilityLabel,
  accessibilityHint,
  isDisabled = false,
  isBusy = false,
  icon,
  style,
  hostRef,
  labelMaxScale,
}: ButtonProps) {
  const isInactive = isDisabled || isBusy;
  // Disabled: muted surface and label instead of fading, so the label still reads at 4.5:1 (it-13).
  const tone = isDisabled ? DISABLED_TONE : LABEL_TONE[variant];
  return (
    <PressableScale
      hostRef={hostRef}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: isInactive, busy: isBusy }}
      disabled={isInactive}
      onPress={onPress}
      style={[styles.base, variantStyles[variant], isDisabled && variant !== 'ghost' && styles.disabled, style]}
      pressedStyle={pressedStyles[variant]}>
      <View style={styles.content}>
        {isBusy ? (
          <ActivityIndicator size="small" color={palette.light[tone]} />
        ) : (
          icon
        )}
        <AppText variant="label" tone={tone} maxScale={labelMaxScale}>
          {label}
        </AppText>
      </View>
    </PressableScale>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  base: {
    minHeight: touch.min,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'transparent',
  },
  content: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  disabled: { backgroundColor: c.surfaceMuted, borderColor: c.border },
});

const variantStyles = StyleSheet.create({
  primary: { backgroundColor: c.primary, borderColor: c.primary },
  secondary: { backgroundColor: c.surface, borderColor: c.border },
  danger: { backgroundColor: c.alertStrong, borderColor: c.alertStrong },
  'danger-outline': { backgroundColor: c.surface, borderColor: c.alertBorder },
  ghost: { backgroundColor: 'transparent' },
});

const pressedStyles = StyleSheet.create({
  primary: { backgroundColor: c.primaryPressed },
  secondary: { backgroundColor: c.surfaceMuted },
  danger: { opacity: 0.85 },
  'danger-outline': { backgroundColor: c.alertSoft },
  ghost: { backgroundColor: c.surfaceMuted },
});

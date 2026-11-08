import { SymbolView } from 'expo-symbols';
import type { Ref } from 'react';
import { StyleSheet, View, type HostInstance } from 'react-native';

import { palette, radii, spacing, touch } from '@/theme';

import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

type CheckboxRowProps = {
  label: string;
  description?: string;
  isChecked: boolean;
  onChange: (isChecked: boolean) => void;
  error?: string | null;
  ref?: Ref<HostInstance>;
};

const BOX = 22;
const ICON_SIZE = 16;

/** A whole-row checkbox: label (and optional description) beside the box. */
export function CheckboxRow({
  label,
  description,
  isChecked,
  onChange,
  error,
  ref,
}: CheckboxRowProps) {
  const spoken = [label, description, error].filter(Boolean).join('. ');
  return (
    <View style={styles.wrap}>
      <PressableScale
        hostRef={ref}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: isChecked }}
        accessibilityLabel={spoken}
        onPress={() => onChange(!isChecked)}
        style={styles.row}
        pressedStyle={styles.pressed}>
        <View style={[styles.box, isChecked && styles.boxChecked, error ? styles.boxError : null]}>
          {isChecked && (
            <SymbolView
              name={{ ios: 'checkmark', android: 'check', web: 'check' }}
              size={ICON_SIZE}
              tintColor={palette.light.onPrimary}
              fallback={null}
            />
          )}
        </View>
        <View style={styles.text}>
          <AppText variant="bodyStrong">{label}</AppText>
          {description && <AppText tone="textMuted">{description}</AppText>}
        </View>
      </PressableScale>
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
  wrap: { gap: spacing.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    minHeight: touch.min,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
    borderRadius: radii.sm,
  },
  pressed: { backgroundColor: c.surfaceMuted },
  box: {
    width: BOX,
    height: BOX,
    marginTop: 1,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: c.textMuted,
    backgroundColor: c.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxChecked: { backgroundColor: c.primary, borderColor: c.primary },
  boxError: { borderColor: c.alertBorder },
  text: { flex: 1, gap: 2 },
});

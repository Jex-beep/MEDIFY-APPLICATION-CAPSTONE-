import { StyleSheet, View } from 'react-native';

import { palette, radii, spacing, touch } from '@/theme';

import { AppText } from './AppText';
import { PressableScale } from './PressableScale';

export interface SegmentOption<T extends string> {
  value: T;
  label: string;
}

type SegmentedControlProps<T extends string> = {
  /** Spoken name of the whole control, e.g. "Period". */
  label: string;
  options: readonly SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
};

/** Two or more equal segments (157 "This week / This month"). Each one is a tab that announces its selection. */
export function SegmentedControl<T extends string>({ label, options, value, onChange }: SegmentedControlProps<T>) {
  return (
    <View style={styles.track} accessibilityRole="tablist" aria-label={label}>
      {options.map((option) => {
        const isSelected = option.value === value;
        return (
          <PressableScale
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onChange(option.value)}
            style={[styles.segment, isSelected && styles.selected]}
            pressedStyle={isSelected ? null : styles.pressed}>
            <AppText variant="label" tone={isSelected ? 'onPrimary' : 'primary'}>
              {option.label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    padding: spacing.xs,
    gap: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: c.surfaceMuted,
  },
  segment: {
    flex: 1,
    minHeight: touch.min,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderRadius: radii.sm,
  },
  selected: { backgroundColor: c.primary },
  pressed: { backgroundColor: c.border },
});

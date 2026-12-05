import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';
import { palette, radii, spacing, useTextScale, type TextSize } from '@/theme';

import { AccountSection } from './AccountSection';

export const TEXT_SIZE_COPY = {
  title: 'Text size',
  label: 'Size of text and icons on this device',
  sampleLabel: 'Sample',
  sample: 'Metformin 500 mg, 8:00 am',
  note: 'Your phone’s own text size is added to this, up to a limit.',
} as const;

const OPTIONS: readonly RadioOption<TextSize>[] = [
  { value: 'small', label: 'Small' },
  { value: 'default', label: 'Default' },
  { value: 'large', label: 'Large' },
  { value: 'extraLarge', label: 'Extra large' },
];

/**
 * Text size (it-19 F10, D8): Small to Extra large for this device, with a live sample. A
 * vertical list, so it still fits at Extra large on a 360 dp phone.
 */
export function TextSizeCard() {
  const { size, setSize } = useTextScale();
  return (
    <AccountSection title={TEXT_SIZE_COPY.title}>
      <RadioGroup label={TEXT_SIZE_COPY.label} options={OPTIONS} value={size} onChange={setSize} />
      <View style={styles.sample} accessible accessibilityLabel={`${TEXT_SIZE_COPY.sampleLabel}: ${TEXT_SIZE_COPY.sample}`}>
        <AppText variant="label" tone="textMuted">{TEXT_SIZE_COPY.sampleLabel}</AppText>
        <AppText variant="bodyStrong" testID="text-size-sample">{TEXT_SIZE_COPY.sample}</AppText>
      </View>
      <AppText tone="textMuted">{TEXT_SIZE_COPY.note}</AppText>
    </AccountSection>
  );
}

const styles = StyleSheet.create({
  sample: {
    gap: spacing.xs,
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: palette.light.surfaceMuted,
  },
});

import { StyleSheet, View } from 'react-native';

import { palette, spacing } from '@/theme';

type ProgressDotsProps = {
  step: number;
  total: number;
};

const DOT = 8;

/**
 * Step dots (176), hidden from screen readers: the form's subtitle reads "Step 2 of 3" instead.
 * Only the colour changes between steps (D13).
 */
export function ProgressDots({ step, total }: ProgressDotsProps) {
  return (
    <View style={styles.wrap}>
      <View
        style={styles.dots}
        importantForAccessibility="no-hide-descendants"
        accessibilityElementsHidden
        aria-hidden>
        {Array.from({ length: total }, (_, i) => (
          <View key={i} style={[styles.dot, i + 1 === step && styles.dotActive]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'center' },
  dots: { flexDirection: 'row', gap: spacing.sm, paddingVertical: spacing.sm },
  dot: { width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: palette.light.border },
  dotActive: { backgroundColor: palette.light.textMuted },
});

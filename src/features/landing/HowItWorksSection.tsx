import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { palette, radii, spacing } from '@/theme';

import { HOW_HEADING, HOW_STEPS } from './landing-copy';
import { SectionHeader } from './SectionHeader';

const BADGE = 40;

/** Four numbered steps (143). Wraps from four in a row to one per line. */
export function HowItWorksSection() {
  return (
    <View style={styles.section}>
      <SectionHeader eyebrow="How it works" title={HOW_HEADING} />
      <View role="list" style={styles.steps}>
        {HOW_STEPS.map((step, i) => (
          <View key={step} role="listitem" style={styles.step}>
            <View style={styles.badge}>
              <AppText variant="label" tone="takenStrong" accessibilityLabel={`Step ${i + 1}`}>
                {String(i + 1).padStart(2, '0')}
              </AppText>
            </View>
            <AppText>{step}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  section: { gap: spacing.xl, paddingVertical: spacing.xxl },
  steps: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xl },
  step: { flexGrow: 1, flexBasis: 220, gap: spacing.md },
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: radii.pill,
    borderWidth: 2,
    borderColor: c.takenBorder,
    backgroundColor: c.takenSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

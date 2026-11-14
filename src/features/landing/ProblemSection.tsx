import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { elevation, layout, palette, radii, spacing } from '@/theme';

import { PROBLEM_HEADING, PROBLEM_POINTS, PROBLEM_SOURCE } from './landing-copy';
import { SectionHeader } from './SectionHeader';

/**
 * The coral band (143), using only the interview findings (no statistics). Text on the coral
 * is the body text colour (5.3:1, see contrast.test.ts); the points sit on white cards.
 */
export function ProblemSection() {
  return (
    <View style={styles.band}>
      <View style={styles.inner}>
        <SectionHeader title={PROBLEM_HEADING} tone="text" isCentred />
        <View role="list" style={styles.cards}>
          {PROBLEM_POINTS.map((point) => (
            <View key={point.number} role="listitem" style={styles.card}>
              <AppText variant="counter" tone="toTakeStrong" aria-hidden>
                {point.number}
              </AppText>
              <AppText variant="bodyStrong">{point.text}</AppText>
            </View>
          ))}
        </View>
        <AppText tone="text" style={styles.source}>
          {PROBLEM_SOURCE}
        </AppText>
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  band: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: c.accent,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxxl,
  },
  inner: { width: '100%', maxWidth: layout.maxContent, gap: spacing.xl },
  cards: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.lg },
  card: {
    flexGrow: 1,
    flexBasis: 240,
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: c.surface,
    boxShadow: elevation.raised,
  },
  source: { textAlign: 'center' },
});

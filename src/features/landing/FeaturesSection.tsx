import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { headingProps } from '@/components/ui/heading';
import { elevation, palette, radii, spacing } from '@/theme';

import { FEATURES, FEATURES_HEADING, FEATURES_LEAD } from './landing-copy';
import { SectionHeader } from './SectionHeader';

const ICON = 36;
const TWO_COLUMNS_FROM = 600;
const GRID_GAP = spacing.lg;

type FeaturesSectionProps = {
  /** Content width in px: 3 columns when wide, 2 from 600, else 1. */
  width: number;
  isWide: boolean;
};

/** Six honest feature cards (143, C61). */
export function FeaturesSection({ width, isWide }: FeaturesSectionProps) {
  const columns = isWide ? 3 : width >= TWO_COLUMNS_FROM ? 2 : 1;
  const cardWidth = (width - GRID_GAP * (columns - 1)) / columns;
  return (
    <View style={styles.section}>
      <SectionHeader eyebrow="Core features" title={FEATURES_HEADING} lead={FEATURES_LEAD} />
      <View role="list" style={styles.grid}>
        {FEATURES.map((feature, i) => (
          <View key={feature.title} role="listitem" style={[styles.card, { width: Math.floor(cardWidth) }]}>
            <View style={[styles.icon, i % 2 === 1 && styles.iconAlt]} aria-hidden>
              <View style={[styles.iconDot, i % 2 === 1 && styles.iconDotAlt]} />
            </View>
            <AppText variant="heading" tone="brandDark" {...headingProps(3)}>
              {feature.title}
            </AppText>
            <AppText tone="textMuted">{feature.body}</AppText>
          </View>
        ))}
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  section: { gap: spacing.xl, paddingVertical: spacing.xxl },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: GRID_GAP },
  card: {
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  icon: {
    width: ICON,
    height: ICON,
    borderRadius: radii.md,
    backgroundColor: c.takenSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  iconAlt: { backgroundColor: c.toTakeSoft },
  iconDot: { width: ICON / 3, height: ICON / 2, borderRadius: radii.pill, backgroundColor: c.takenStrong },
  iconDotAlt: { backgroundColor: c.accent },
});

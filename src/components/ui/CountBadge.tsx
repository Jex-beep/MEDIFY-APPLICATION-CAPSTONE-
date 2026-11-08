import { StyleSheet, View } from 'react-native';

import { palette, radii, spacing } from '@/theme';

import { AppText } from './AppText';

type CountBadgeProps = {
  count: number;
  /** Spoken text, e.g. "5 doses". The badge itself is decorative for screen readers otherwise. */
  accessibilityLabel?: string;
};

const BADGE_SIZE = 32;

/** Round dark-green count, as next to each part of the day (148, 171). */
export function CountBadge({ count, accessibilityLabel }: CountBadgeProps) {
  return (
    <View
      style={styles.badge}
      accessible={accessibilityLabel !== undefined}
      accessibilityLabel={accessibilityLabel}>
      <AppText variant="label" tone="onPrimary">
        {count}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: BADGE_SIZE,
    height: BADGE_SIZE,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.pill,
    backgroundColor: palette.light.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

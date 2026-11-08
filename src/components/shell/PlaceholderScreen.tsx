import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import { formatLongDate } from '@/lib/format';
import { elevation, layout, palette, radii, spacing } from '@/theme';

type PlaceholderScreenProps = {
  title: string;
  /** One sentence on what this part of Medify will do. */
  description: string;
  children?: ReactNode;
};

/** Stand-in for screens that arrive in later iterations. */
export function PlaceholderScreen({ title, description, children }: PlaceholderScreenProps) {
  const today = formatLongDate(repositories.clock.now());
  return (
    <Screen>
      <View style={styles.column}>
        <View>
          <AppText variant="display" accessibilityRole="header">
            {title}
          </AppText>
          <AppText tone="textMuted">{today}</AppText>
        </View>
        <View style={styles.card}>
          <AppText variant="bodyStrong">
            This part of Medify is coming in the next iteration.
          </AppText>
          <AppText tone="textMuted">{description}</AppText>
        </View>
        {children}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: layout.singleColumn,
    alignSelf: 'center',
    gap: spacing.xl,
  },
  card: {
    gap: spacing.sm,
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: palette.light.surface,
    borderWidth: 1,
    borderColor: palette.light.border,
    boxShadow: elevation.card,
  },
});

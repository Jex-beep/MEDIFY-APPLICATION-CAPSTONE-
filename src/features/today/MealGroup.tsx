import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { spacing } from '@/theme';

type MealGroupProps = {
  label: string;
  count: number;
  children: ReactNode;
};

/** "Before a meal · 3" followed by its dose cards. */
export function MealGroup({ label, count, children }: MealGroupProps) {
  return (
    <View style={styles.group}>
      <AppText variant="bodyStrong" tone="takenStrong" accessibilityRole="header">
        {label} · {count}
      </AppText>
      <View style={styles.cards}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: spacing.sm },
  cards: { gap: spacing.md },
});

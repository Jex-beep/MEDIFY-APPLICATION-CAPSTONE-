import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { TodayFilter } from '@/domain/today';
import { palette, radii, spacing } from '@/theme';

const MESSAGES: Readonly<Record<TodayFilter, string>> = {
  toTake: 'No doses are waiting to be confirmed.',
  taken: 'Nothing has been logged yet today.',
  notConfirmed: 'Every dose so far was confirmed in time.',
};

/** Shown when the selected counter has nothing in it. */
export function FilterEmpty({ filter }: { filter: TodayFilter }) {
  return (
    <View style={styles.card}>
      <AppText tone="textMuted" style={styles.center}>
        {MESSAGES[filter]}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: palette.light.surface,
    borderWidth: 1,
    borderColor: palette.light.border,
  },
  center: { textAlign: 'center' },
});

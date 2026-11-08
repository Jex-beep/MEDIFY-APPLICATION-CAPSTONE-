import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { palette, radii, spacing } from '@/theme';

/** No medicines yet (171, right). */
export function EmptyToday() {
  return (
    <View style={styles.card}>
      <AppText variant="heading" style={styles.center} accessibilityRole="header">
        No doses scheduled for today
      </AppText>
      <AppText tone="textMuted" style={styles.center}>
        Once you add a medicine and the times you take it, this screen shows each dose and whether
        you have taken it.
      </AppText>
      <Button label="Add a medicine" onPress={() => router.push('/medicines/new')} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.lg,
    paddingVertical: spacing.xxl,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.light.border,
    backgroundColor: palette.light.surface,
  },
  center: { textAlign: 'center' },
});

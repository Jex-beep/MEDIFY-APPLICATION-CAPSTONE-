import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { spacing } from '@/theme';

/** Supply with no current medicines (it-5 D10). */
export function SupplyEmpty() {
  return (
    <View style={styles.empty}>
      <AppText variant="heading" style={styles.center} accessibilityRole="header">
        No medicines to count yet
      </AppText>
      <AppText tone="textMuted" style={styles.center}>
        Once you add a medicine, you can record how many you have here, and Medify will tell you before it runs out.
      </AppText>
      <Button label="Add a medicine" onPress={() => router.push('/medicines/new')} />
    </View>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: spacing.md, paddingVertical: spacing.xxl },
  center: { textAlign: 'center' },
});

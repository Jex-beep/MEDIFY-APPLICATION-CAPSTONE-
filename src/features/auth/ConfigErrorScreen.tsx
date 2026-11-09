import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { AppText } from '@/components/ui/AppText';
import { CONFIG_ERROR_MESSAGE } from '@/lib/supabase/config';
import { palette, spacing } from '@/theme';

const LOGO = 64;

/** A release build with no backend configured (plan D1). Never shows a technical reason. */
export function ConfigErrorScreen() {
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body} role="alert">
        <MedifyLogo size={LOGO} hasWordmark={false} />
        <AppText variant="title" style={styles.centre} accessibilityRole="header">
          {CONFIG_ERROR_MESSAGE}
        </AppText>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  body: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.xl, padding: spacing.xl },
  centre: { textAlign: 'center' },
});

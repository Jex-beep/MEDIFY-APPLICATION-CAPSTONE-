import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { palette, spacing } from '@/theme';

import { useAuth } from './use-auth';

const LOGO = 64;
const MAX_WIDTH = 400;

/**
 * Signed in, but the account (and so whether reminders and alerts are on) could not be loaded
 * after a retry. Shown instead of Today, so nothing suggests alerts are running (review round 1).
 */
export function AccountUnavailableScreen() {
  const { retryProfile, signOut } = useAuth();
  const [isBusy, setIsBusy] = useState(false);
  const retry = async () => {
    if (isBusy) return;
    setIsBusy(true);
    try {
      await retryProfile();
    } finally {
      setIsBusy(false);
    }
  };
  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.body} role="alert">
        <MedifyLogo size={LOGO} hasWordmark={false} />
        <AppText variant="title" accessibilityRole="header" style={styles.centre}>
          We could not load your account.
        </AppText>
        <AppText tone="textMuted" style={styles.centre}>
          Check your internet connection and try again.
        </AppText>
        <View style={styles.actions}>
          <Button label="Try again" onPress={retry} isBusy={isBusy} />
          <Button variant="ghost" label="Sign out" onPress={signOut} />
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  body: {
    flex: 1,
    alignSelf: 'center',
    width: '100%',
    maxWidth: MAX_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.lg,
    padding: spacing.xl,
  },
  centre: { textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: spacing.sm },
});

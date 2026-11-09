import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { palette, radii, spacing } from '@/theme';

import { useAuth } from './use-auth';
import { useStatusAction } from './use-status-action';

/**
 * [SIGN-OFF, safety] After "Not now", a persistent banner on Today and Medicines says that
 * reminders and alerts are off. It has no Dismiss: without it the user could think they run.
 */
export function AccountStatusBanner() {
  const auth = useAuth();
  const { copy, isBusy, error, run } = useStatusAction();
  if (!copy || !auth.isStatusPromptDismissed) return null;
  return (
    <View style={styles.banner} role="status" accessibilityLiveRegion="polite">
      <AppText variant="bodyStrong" tone="lateStrong">
        {copy.banner}
      </AppText>
      {error && (
        <AppText tone="alertStrong" role="alert">
          {error}
        </AppText>
      )}
      <View style={styles.action}>
        <Button variant="secondary" label={copy.action} onPress={run} isBusy={isBusy} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: palette.light.lateBorder,
    backgroundColor: palette.light.lateSoft,
  },
  action: { alignSelf: 'flex-start' },
});

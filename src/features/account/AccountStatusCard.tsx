import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { deactivatedStatusText, deletionStatusText } from '@/domain/account-copy';
import { useAuth } from '@/features/auth/use-auth';
import { useStatusAction } from '@/features/auth/use-status-action';

import { AccountSection } from './AccountSection';

/**
 * Replaces "Deactivate your account" while the account is deactivated or set for deletion
 * (after "Not now" at sign-in). Reuses the it-3 reactivate / cancel deletion action. A
 * deactivated account also sees its purge date when known (it-16 D9).
 */
export function AccountStatusCard() {
  const { profile } = useAuth();
  const { copy, isBusy, error, run } = useStatusAction();
  if (!copy || !profile) return null;
  const text =
    copy.kind === 'deactivated' ? deactivatedStatusText(profile.keepUntil) : deletionStatusText(profile.deletionDueAt);
  return (
    <AccountSection title={copy.kind === 'deactivated' ? 'Your account is deactivated' : 'Your account is set to be deleted'}>
      <View role="status" accessibilityLiveRegion="polite">
        <AppText>{text}</AppText>
      </View>
      {error && (
        <AppText tone="alertStrong" role="alert">
          {error}
        </AppText>
      )}
      <View style={styles.start}>
        <Button label={copy.action} onPress={run} isBusy={isBusy} />
      </View>
    </AccountSection>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
});

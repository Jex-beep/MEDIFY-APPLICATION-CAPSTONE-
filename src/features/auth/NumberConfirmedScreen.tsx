import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { maskPhone } from '@/lib/phone';
import { palette, radii } from '@/theme';

import { AuthLayout } from './AuthLayout';
import { useAuth } from './use-auth';

const ICON = 28;
const BADGE = 56;

/**
 * Number confirmed (147 / 170). [SIGN-OFF, safety] the mockup's "Reminders and companion alerts
 * will be sent by SMS" is dropped: SMS sending is not built, so the claim would be false.
 */
export function NumberConfirmedScreen() {
  const auth = useAuth();
  const name = auth.profile?.displayName ?? auth.pendingName ?? '';
  const phone = auth.pendingPhone ?? auth.profile?.phone ?? null;
  const numberText = phone ? ` Your number ${maskPhone(phone)} is confirmed.` : '';
  return (
    <AuthLayout
      title="Number confirmed"
      icon={
        <View style={styles.badge} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <SymbolView
            name={{ ios: 'checkmark', android: 'check', web: 'check' }}
            size={ICON}
            tintColor={palette.light.onPrimary}
            fallback={null}
          />
        </View>
      }>
      <AppText style={styles.centre}>
        Your account is ready{name ? `, ${name}` : ''}.{numberText}
      </AppText>
      {auth.sessionWarning && (
        <View role="status" accessibilityLiveRegion="polite">
          <NoticeBox tone="late">{auth.sessionWarning}</NoticeBox>
        </View>
      )}
      <Button label="Go to Today" onPress={auth.finishWelcome} />
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  badge: {
    width: BADGE,
    height: BADGE,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.light.primary,
  },
  centre: { textAlign: 'center' },
});

import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { AUTH_ERROR_MESSAGES } from '@/data/auth/auth-errors';
import { validateCode } from '@/domain/auth-validation';
import { maskPhone } from '@/lib/phone';
import { spacing } from '@/theme';

import { AuthLayout } from './AuthLayout';
import { OtpInput } from './OtpInput';
import { useAuth } from './use-auth';
import { useResendTimer } from './use-resend-timer';

const SENT_NOTICE = 'We sent a new code.';

/** Check your phone (147 / 170): the 6-digit SMS code, with a 60 s resend timer (D13). */
export function VerifyPhoneScreen() {
  const auth = useAuth();
  const timer = useResendTimer();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isSubmitting = useRef(false);
  const phone = auth.pendingPhone;

  if (!phone) return <Redirect href="/create-account" />;

  const confirm = async () => {
    if (isSubmitting.current) return;
    const invalid = validateCode(code).code;
    if (invalid) {
      setError(invalid);
      AccessibilityInfo.announceForAccessibility(invalid);
      return;
    }
    isSubmitting.current = true;
    setIsBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await auth.verifyPhone(code);
      if (result.ok) return;
      const message = AUTH_ERROR_MESSAGES[result.error.code].title;
      setError(message);
      AccessibilityInfo.announceForAccessibility(message);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  };

  const resend = async () => {
    setError(null);
    const result = await auth.resendCode();
    if (!result.ok) {
      const message = AUTH_ERROR_MESSAGES[result.error.code].title;
      setError(message);
      AccessibilityInfo.announceForAccessibility(message);
      return;
    }
    setNotice(SENT_NOTICE);
    AccessibilityInfo.announceForAccessibility(SENT_NOTICE);
    timer.restart();
  };

  const changeNumber = () => {
    auth.changeNumber();
    if (router.canGoBack()) router.back();
    else router.replace('/create-account');
  };

  return (
    <AuthLayout
      title="Check your phone"
      subtitle={`We sent a 6-digit code by SMS to ${maskPhone(phone)}. Enter it below.`}>
      <OtpInput value={code} onChange={setCode} error={error} />
      <Button label="Confirm number" onPress={confirm} isBusy={isBusy} />
      <View style={styles.centreBlock}>
        {timer.canResend ? (
          <Button variant="ghost" label="Send a new code" onPress={resend} />
        ) : (
          <AppText tone="textMuted">Send a new code in {timer.label}</AppText>
        )}
        {notice && (
          <AppText tone="takenStrong" role="status">
            {notice}
          </AppText>
        )}
        <View style={styles.row}>
          <AppText tone="textMuted">Wrong number?</AppText>
          <Button variant="ghost" label="Change it" onPress={changeNumber} />
        </View>
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  centreBlock: { alignItems: 'center', gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', justifyContent: 'center' },
});

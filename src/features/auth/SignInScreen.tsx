import { Link, router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, Platform, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { CheckboxRow } from '@/components/ui/CheckboxRow';
import { Dialog } from '@/components/ui/Dialog';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { PressableScale } from '@/components/ui/PressableScale';
import { TextField } from '@/components/ui/TextField';
import { AUTH_ERROR_MESSAGES, type AuthMessage } from '@/data/auth/auth-errors';
import { signedOutNoticeCopy } from '@/domain/account-copy';
import { validateSignIn } from '@/domain/auth-validation';
import type { FieldErrors } from '@/domain/medicine-validation';
import { normalizePhMobile } from '@/lib/phone';
import { spacing, touch } from '@/theme';

import { AuthErrorBox } from './AuthErrorBox';
import { AuthLayout } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { useAuth } from './use-auth';

const isWeb = Platform.OS === 'web';

/** Log in (144 / 169). Errors show above the fields and are announced (D13). */
export function SignInScreen() {
  const auth = useAuth();
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [isRemembered, setIsRemembered] = useState(false);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [authError, setAuthError] = useState<AuthMessage | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const [isForgotOpen, setIsForgotOpen] = useState(false);
  const isSubmitting = useRef(false);

  const submit = async () => {
    // Blocks a second tap before the busy state has re-rendered.
    if (isSubmitting.current) return;
    // The "your account is deactivated / will be deleted" notice ends with this attempt (it-7 D5).
    auth.clearSignedOutNotice();
    const fieldErrors = validateSignIn({ phone, password });
    setErrors(fieldErrors);
    setAuthError(null);
    const first = Object.values(fieldErrors)[0];
    const e164 = normalizePhMobile(phone);
    if (first || !e164) {
      if (first) AccessibilityInfo.announceForAccessibility(first);
      return;
    }
    isSubmitting.current = true;
    setIsBusy(true);
    try {
      const result = await auth.signIn({ phone: e164, password, remember: !isWeb || isRemembered });
      if (result.ok) return;
      if (result.error.code === 'PHONE_NOT_CONFIRMED') {
        auth.setPendingPhone(e164, password);
        await auth.resendCode(e164);
        router.push('/verify');
        return;
      }
      const message = AUTH_ERROR_MESSAGES[result.error.code];
      setAuthError(message);
      AccessibilityInfo.announceForAccessibility(`${message.title} ${message.body ?? ''}`);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  };

  const isCredentialError = authError !== null;
  const notice = auth.signedOutNotice ? signedOutNoticeCopy(auth.signedOutNotice) : null;
  return (
    <AuthLayout title="Log in to your account" subtitle="Welcome back! Please enter your details.">
      {notice && (
        <View role="status" accessibilityLiveRegion="polite">
          <NoticeBox tone="info" title={notice.title}>
            {notice.body}
          </NoticeBox>
        </View>
      )}
      {authError && <AuthErrorBox message={authError} />}
      <TextField
        label="Mobile number"
        value={phone}
        onChangeText={setPhone}
        placeholder="0917 555 0134"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        error={errors.phone}
        isInvalid={isCredentialError}
      />
      <PasswordField
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        isInvalid={isCredentialError}
        onSubmitEditing={submit}
      />
      <View style={styles.row}>
        {isWeb && (
          <View style={styles.flex}>
            <CheckboxRow label="Remember me" isChecked={isRemembered} onChange={setIsRemembered} />
          </View>
        )}
        <Button variant="ghost" label="Forgot password?" onPress={() => setIsForgotOpen(true)} />
      </View>
      <Button label="Sign in" onPress={submit} isBusy={isBusy} />
      <View style={styles.footer}>
        <AppText tone="textMuted">New to Medify?</AppText>
        <Button
          variant="ghost"
          label="Create an account"
          onPress={() => router.push('/create-account')}
        />
      </View>
      {isWeb && (
        <Link href="/home" asChild>
          <PressableScale accessibilityRole="link" style={styles.about}>
            <AppText tone="primary" variant="label">
              About Medify
            </AppText>
          </PressableScale>
        </Link>
      )}
      <Dialog
        isVisible={isForgotOpen}
        onClose={() => setIsForgotOpen(false)}
        title="Forgot password?"
        actions={<Button label="OK" onPress={() => setIsForgotOpen(false)} />}>
        <AppText style={styles.centre}>
          Resetting your password by SMS arrives in the next version of Medify.
        </AppText>
      </Dialog>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', flexWrap: 'wrap', gap: spacing.sm },
  flex: { flex: 1, minWidth: 160 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' },
  centre: { textAlign: 'center' },
  about: { alignSelf: 'center', minHeight: touch.min, justifyContent: 'center', paddingHorizontal: spacing.md },
});

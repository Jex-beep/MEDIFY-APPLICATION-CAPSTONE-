import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import { AUTH_ERROR_MESSAGES, type AuthMessage } from '@/data/auth/auth-errors';
import { AUTH_MESSAGES, validateSignUp } from '@/domain/auth-validation';
import type { FieldErrors } from '@/domain/medicine-validation';
import { formatLocalPhone, normalizePhMobile } from '@/lib/phone';
import { spacing } from '@/theme';

import { AuthErrorBox } from './AuthErrorBox';
import { AuthLayout } from './AuthLayout';
import { PasswordField } from './PasswordField';
import { useAuth } from './use-auth';

/**
 * Create your account (146 / 170). One name field on every width ([SIGN-OFF, minor]): it is
 * the single name a companion sees. A returning "Wrong number? Change it" keeps name and number.
 */
export function CreateAccountScreen() {
  const auth = useAuth();
  const [name, setName] = useState(auth.pendingName ?? '');
  const [phone, setPhone] = useState(auth.pendingPhone ? formatLocalPhone(auth.pendingPhone) : '');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [authError, setAuthError] = useState<AuthMessage | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isSubmitting = useRef(false);

  const submit = async () => {
    if (isSubmitting.current) return;
    const fieldErrors = validateSignUp({ name, phone, password });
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
      const result = await auth.signUp({ name, phone: e164, password });
      if (result.ok) {
        router.push('/verify');
        return;
      }
      if (result.error.code === 'WEAK_PASSWORD') {
        setErrors({ password: AUTH_MESSAGES.passwordShort });
        AccessibilityInfo.announceForAccessibility(AUTH_MESSAGES.passwordShort);
        return;
      }
      const message = AUTH_ERROR_MESSAGES[result.error.code];
      setAuthError(message);
      AccessibilityInfo.announceForAccessibility(message.title);
    } finally {
      isSubmitting.current = false;
      setIsBusy(false);
    }
  };

  return (
    <AuthLayout
      title="Create your account"
      subtitle="One account. You can track your own medicines, be someone's companion, or both.">
      {authError && <AuthErrorBox message={authError} />}
      <TextField
        label="Your name"
        hint="This is the name a companion sees in an alert."
        value={name}
        onChangeText={setName}
        placeholder="Enter your name"
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        error={errors.name}
      />
      <TextField
        label="Mobile number"
        hint="We'll text you a 6-digit code to confirm this number."
        value={phone}
        onChangeText={setPhone}
        placeholder="0917 555 0134"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        error={errors.phone}
      />
      <PasswordField
        isNew
        hint="At least 8 characters."
        value={password}
        onChangeText={setPassword}
        error={errors.password}
        onSubmitEditing={submit}
      />
      <View style={styles.actions}>
        <Button
          variant="secondary"
          label="Cancel"
          onPress={() => router.replace('/sign-in')}
          style={styles.flex}
        />
        <Button label="Create account" onPress={submit} isBusy={isBusy} style={styles.flex} />
      </View>
      <View style={styles.footer}>
        <AppText tone="textMuted">Already have an account?</AppText>
        <Button variant="ghost" label="Sign in" onPress={() => router.replace('/sign-in')} />
      </View>
    </AuthLayout>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', flexWrap: 'wrap' },
});

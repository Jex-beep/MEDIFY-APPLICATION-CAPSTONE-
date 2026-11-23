import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { PasswordResetRepository } from '@/data/auth/password-reset-repository';
import { validateCode } from '@/domain/auth-validation';
import { spacing } from '@/theme';

import { AuthErrorBox } from '../AuthErrorBox';
import { OtpInput } from '../OtpInput';
import { useResendTimer } from '../use-resend-timer';
import { useSingleFlight } from './use-single-flight';

/** Neutral like the first answer (C106): it never says whether the number has an account. */
const RESENT_NOTICE = "If this number has a Medify account, we've texted it a new code.";

type EnterCodeStepProps = {
  repository: PasswordResetRepository;
  phone: string;
  onVerified: () => void;
  onDifferentNumber: () => void;
};

/** Step 2 (it-16 D8): the 6-digit code, with the 60 s resend timer from sign-up. */
export function EnterCodeStep({ repository, phone, onVerified, onDifferentNumber }: EnterCodeStepProps) {
  const flight = useSingleFlight();
  const timer = useResendTimer();
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const report = (message: string) => {
    setError(message);
    AccessibilityInfo.announceForAccessibility(message);
  };

  const confirm = () =>
    flight.run(async () => {
      const invalid = validateCode(code).code ?? null;
      setCodeError(invalid);
      setError(null);
      setNotice(null);
      if (invalid) return AccessibilityInfo.announceForAccessibility(invalid);
      const result = await repository.verifyCode(phone, code);
      if (result.ok) return onVerified();
      report(result.error.message);
    });

  const resend = () =>
    flight.run(async () => {
      setError(null);
      setNotice(null);
      const result = await repository.requestCode(phone);
      if (!result.ok) return report(result.error.message);
      setCode('');
      setNotice(RESENT_NOTICE);
      AccessibilityInfo.announceForAccessibility(RESENT_NOTICE);
      timer.restart();
    });

  return (
    <>
      {error && <AuthErrorBox message={{ title: error }} />}
      <OtpInput value={code} onChange={setCode} error={codeError} />
      <Button label="Continue" onPress={confirm} isBusy={flight.isBusy} />
      <View style={styles.centreBlock}>
        {timer.canResend ? (
          <Button variant="ghost" label="Send a new code" onPress={resend} isDisabled={flight.isBusy} />
        ) : (
          <AppText tone="textMuted">Send a new code in {timer.label}</AppText>
        )}
        {notice && (
          <AppText tone="takenStrong" role="status" style={styles.centre}>
            {notice}
          </AppText>
        )}
        <Button variant="ghost" label="Use a different number" onPress={onDifferentNumber} />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  centreBlock: { alignItems: 'center', gap: spacing.sm },
  centre: { textAlign: 'center' },
});

import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import type { PasswordResetRepository } from '@/data/auth/password-reset-repository';
import { validatePhone } from '@/domain/auth-validation';
import { normalizePhMobile } from '@/lib/phone';

import { AuthErrorBox } from '../AuthErrorBox';
import { useSingleFlight } from './use-single-flight';

type RequestCodeStepProps = {
  repository: PasswordResetRepository;
  phoneText: string;
  onPhoneTextChange: (text: string) => void;
  /** An error carried over from a later step ("Your code has expired. Start again ..."). */
  carriedError: string | null;
  onSent: (phone: string) => void;
  onBackToSignIn: () => void;
};

/** Step 1 (it-16 D8): the number. The answer is the same whether or not it has an account. */
export function RequestCodeStep({
  repository,
  phoneText,
  onPhoneTextChange,
  carriedError,
  onSent,
  onBackToSignIn,
}: RequestCodeStepProps) {
  const flight = useSingleFlight();
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(carriedError);

  const send = () =>
    flight.run(async () => {
      const invalid = validatePhone(phoneText).phone ?? null;
      const e164 = normalizePhMobile(phoneText);
      setFieldError(invalid);
      setError(null);
      if (invalid || !e164) {
        if (invalid) AccessibilityInfo.announceForAccessibility(invalid);
        return;
      }
      const result = await repository.requestCode(e164);
      if (result.ok) return onSent(e164);
      setError(result.error.message);
      AccessibilityInfo.announceForAccessibility(result.error.message);
    });

  return (
    <>
      {error && <AuthErrorBox message={{ title: error }} />}
      <TextField
        label="Mobile number"
        value={phoneText}
        onChangeText={onPhoneTextChange}
        placeholder="0917 555 0134"
        keyboardType="phone-pad"
        autoComplete="tel"
        textContentType="telephoneNumber"
        error={fieldError}
        onSubmitEditing={send}
      />
      <Button label="Send code" onPress={send} isBusy={flight.isBusy} />
      <Button variant="ghost" label="Back to Log in" onPress={onBackToSignIn} />
    </>
  );
}

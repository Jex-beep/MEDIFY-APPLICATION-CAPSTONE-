import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import type { PasswordResetErrorCode, PasswordResetRepository } from '@/data/auth/password-reset-repository';
import { validateNewPassword } from '@/domain/auth-validation';

import { AuthErrorBox } from '../AuthErrorBox';
import { PasswordField } from '../PasswordField';
import { useSingleFlight } from './use-single-flight';

type NewPasswordStepProps = {
  repository: PasswordResetRepository;
  /** The password changed: sign in with it (E.164 number from the reset). */
  onSaved: (phone: string, password: string) => Promise<void>;
  /** The code session is gone: back to step 1 with this message. */
  onStartAgain: (message: string) => void;
};

/** Step 3 (it-16 D8): the new password, sent only to the sign-in service. */
export function NewPasswordStep({ repository, onSaved, onStartAgain }: NewPasswordStepProps) {
  const flight = useSingleFlight();
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const save = () =>
    flight.run(async () => {
      const invalid = validateNewPassword(password).password ?? null;
      setFieldError(invalid);
      setError(null);
      if (invalid) return AccessibilityInfo.announceForAccessibility(invalid);
      const result = await repository.setPassword(password);
      if (result.ok) return onSaved(result.data.phone, password);
      const code: PasswordResetErrorCode = result.error.code;
      if (code === 'NO_CODE_SESSION') return onStartAgain(result.error.message);
      setError(result.error.message);
      AccessibilityInfo.announceForAccessibility(result.error.message);
    });

  return (
    <>
      {error && <AuthErrorBox message={{ title: error }} />}
      <PasswordField
        isNew
        label="New password"
        hint="At least 8 characters."
        value={password}
        onChangeText={setPassword}
        error={fieldError}
        onSubmitEditing={save}
      />
      <NoticeBox tone="info">This signs you out of Medify on every other phone and browser.</NoticeBox>
      <Button label="Save and sign in" onPress={save} isBusy={flight.isBusy} />
    </>
  );
}

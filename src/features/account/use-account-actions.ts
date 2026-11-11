import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY } from '@/domain/account-copy';
import { validateDeletePassword, validatePasswordChange } from '@/domain/account-validation';
import type { FieldErrors } from '@/domain/medicine-validation';
import { useAuth } from '@/features/auth/use-auth';

/** One call per tap: a ref blocks a second tap before the busy state has re-rendered. */
function useOnce() {
  const [isBusy, setIsBusy] = useState(false);
  const running = useRef(false);
  const once = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setIsBusy(true);
    try {
      await work();
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  };
  return { isBusy, once };
}

function announce(message: string) {
  AccessibilityInfo.announceForAccessibility(message);
}

/** Deactivate (165 / 183): then the person is signed out with a notice (D5). */
export function useDeactivate(repository: AccountRepository) {
  const auth = useAuth();
  const { isBusy, once } = useOnce();
  const [error, setError] = useState<string | null>(null);
  const run = () =>
    once(async () => {
      setError(null);
      const result = await repository.deactivate();
      if (!result.ok) {
        setError(result.error.message);
        announce(result.error.message);
        return;
      }
      await auth.endSession({ kind: 'deactivated' });
    });
  return { isBusy, error, run, clearError: () => setError(null) };
}

/** Request deletion with the password (166 / 183). The field is cleared after any error. */
export function useRequestDeletion(repository: AccountRepository) {
  const auth = useAuth();
  const { isBusy, once } = useOnce();
  const [password, setPassword] = useState('');
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const run = () =>
    once(async () => {
      setFieldError(null);
      setFormError(null);
      const empty = validateDeletePassword(password).password;
      if (empty) {
        setFieldError(empty);
        announce(empty);
        return;
      }
      const result = await repository.requestDeletion(password);
      if (result.ok) {
        setPassword('');
        await auth.endSession({ kind: 'deletionRequested', dueAt: result.data.deletionDueAt });
        return;
      }
      setPassword('');
      const isFieldError = result.error.code === 'WRONG_PASSWORD' || result.error.code === 'REAUTH_REQUIRED';
      (isFieldError ? setFieldError : setFormError)(result.error.message);
      announce(result.error.message);
    });
  return { password, setPassword, fieldError, formError, isBusy, run };
}

/** Change password (C46): the current and the new one; GoTrue checks the current one. */
export function useChangePassword(repository: AccountRepository, onDone: (message: string) => void) {
  const { isBusy, once } = useOnce();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const run = () =>
    once(async () => {
      const fieldErrors = validatePasswordChange({ currentPassword, newPassword });
      setErrors(fieldErrors);
      setFormError(null);
      const first = Object.values(fieldErrors)[0];
      if (first) return announce(first);
      const result = await repository.changePassword({ currentPassword, newPassword });
      if (result.ok) {
        setCurrentPassword('');
        setNewPassword('');
        announce(ACCOUNT_COPY.passwordChanged);
        onDone(ACCOUNT_COPY.passwordChanged);
        return;
      }
      const { code, message } = result.error;
      if (code === 'WRONG_PASSWORD') {
        setCurrentPassword('');
        setErrors({ currentPassword: message });
      } else if (code === 'SAME_PASSWORD' || code === 'WEAK_PASSWORD') {
        setErrors({ newPassword: message });
      } else {
        setFormError(message);
      }
      announce(message);
    });
  return { currentPassword, setCurrentPassword, newPassword, setNewPassword, errors, formError, isBusy, run };
}

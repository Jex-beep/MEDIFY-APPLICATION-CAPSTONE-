import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY } from '@/domain/account-copy';
import { normalizeEmail, validateDetails } from '@/domain/account-validation';
import type { FieldErrors } from '@/domain/medicine-validation';
import { useAuth } from '@/features/auth/use-auth';

/**
 * "Your details" (164 / 165): name and optional email, one save per tap. On success the
 * profile in AuthProvider is updated so the header name changes at once.
 */
export function useAccountDetails(repository: AccountRepository, onSaved: (message: string) => void) {
  const auth = useAuth();
  const [name, setName] = useState(auth.profile?.displayName ?? '');
  const [email, setEmail] = useState(auth.profile?.email ?? '');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isSaving = useRef(false);

  const save = async () => {
    if (isSaving.current) return;
    const fieldErrors = validateDetails({ name, email });
    setErrors(fieldErrors);
    setFormError(null);
    const first = Object.values(fieldErrors)[0];
    if (first) {
      AccessibilityInfo.announceForAccessibility(first);
      return;
    }
    isSaving.current = true;
    setIsBusy(true);
    try {
      const result = await repository.updateDetails({ displayName: name.trim(), email: normalizeEmail(email) });
      if (!result.ok) {
        setFormError(result.error.code === 'INVALID' ? ACCOUNT_COPY.serverInvalid : result.error.message);
        AccessibilityInfo.announceForAccessibility(result.error.message);
        return;
      }
      setName(result.data.displayName);
      setEmail(result.data.email ?? '');
      auth.updateProfile({ displayName: result.data.displayName, email: result.data.email });
      onSaved(ACCOUNT_COPY.saved);
    } finally {
      isSaving.current = false;
      setIsBusy(false);
    }
  };

  return { name, setName, email, setEmail, errors, formError, isBusy, save };
}

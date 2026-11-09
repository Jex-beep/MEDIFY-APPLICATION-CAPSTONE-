import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { AUTH_ERROR_MESSAGES } from '@/data/auth/auth-errors';

import { statusCopy } from './account-status-copy';
import { useAuth } from './use-auth';

/** Reactivate / cancel deletion, shared by the status dialog and banner. */
export function useStatusAction() {
  const auth = useAuth();
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const copy = statusCopy(auth.profile);

  const run = async (): Promise<boolean> => {
    if (!copy || isBusy) return false;
    setIsBusy(true);
    setError(null);
    try {
      const result = copy.kind === 'deactivated' ? await auth.reactivate() : await auth.cancelDeletion();
      if (result.ok) {
        AccessibilityInfo.announceForAccessibility('Your reminders and alerts are on again.');
        return true;
      }
      setError(AUTH_ERROR_MESSAGES[result.error.code].title);
      return false;
    } finally {
      setIsBusy(false);
    }
  };

  return { copy, isBusy, error, run };
}

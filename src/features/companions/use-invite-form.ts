import { useRef, useState } from 'react';

import type { CompanionErrorCode } from '@/data/companion-types';
import type { Result } from '@/data/types';
import { inviteSuccess } from '@/domain/companion-copy';
import { validateInvitePhone } from '@/domain/companion-validation';
import { maskPhone } from '@/lib/phone';

export type InviteCall = (phone: string) => Promise<Result<{ invitedPhone: string }, CompanionErrorCode>>;

const UNEXPECTED = 'Something went wrong and the request was not sent. Please try again.';

/**
 * The ask form (D14): validated before any call, one call per tap, and the same success text
 * whether or not the number has an account.
 */
export function useInviteForm(invite: InviteCall) {
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const isSending = useRef(false);

  const change = (text: string) => {
    setValue(text);
    setError(null);
  };

  const submit = async () => {
    if (isSending.current) return;
    setSuccess(null);
    const checked = validateInvitePhone(value);
    if ('error' in checked) return setError(checked.error);
    isSending.current = true;
    setIsBusy(true);
    try {
      const result = await invite(checked.phone);
      if (!result.ok) return setError(result.error.message);
      setValue('');
      setSuccess(inviteSuccess(maskPhone(result.data.invitedPhone)));
    } catch {
      setError(UNEXPECTED);
    } finally {
      isSending.current = false;
      setIsBusy(false);
    }
  };

  return { value, change, error, success, isBusy, submit };
}

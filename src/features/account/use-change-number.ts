import { useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import type { AccountErrorCode, AccountRepository } from '@/data/account/account-repository';
import { validateNewPhone, validatePhoneCode, validatePhonePassword } from '@/domain/account-validation';
import { useAuth } from '@/features/auth/use-auth';

export type ChangeNumberStep = 'details' | 'code';

export const NEW_CODE_SENT = 'We sent a new code.';

interface FieldErrors {
  password?: string;
  newPhone?: string;
  code?: string;
}

/** Errors that belong to the new-number field rather than to the whole form. */
const NUMBER_ERRORS: readonly AccountErrorCode[] = ['INVALID', 'SAME_PHONE', 'PHONE_TAKEN', 'SMS_FAILED'];

function announce(message: string) {
  AccessibilityInfo.announceForAccessibility(message);
}

/**
 * Change the mobile number (it-9 D9): the password and the new number, then the code sent to
 * it. The number only changes when the code is confirmed. The password lives in this state
 * only: it is cleared once the code is sent, on "Use a different number", and on close (the
 * dialog is mounted to open it).
 */
export function useChangeNumber(repository: AccountRepository, onChanged: (phone: string) => void) {
  const auth = useAuth();
  const [step, setStep] = useState<ChangeNumberStep>('details');
  const [password, setPassword] = useState('');
  const [newPhone, setNewPhone] = useState('');
  const [code, setCode] = useState('');
  /** The E.164 number the code was sent to. */
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [isBusy, setIsBusy] = useState(false);
  const running = useRef(false);

  // One call per tap: a ref blocks a second tap before the busy state has re-rendered.
  const once = async (work: () => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setIsBusy(true);
    setFormError(null);
    setNotice(null);
    try {
      await work();
    } finally {
      running.current = false;
      setIsBusy(false);
    }
  };

  const fail = (fields: FieldErrors, form: string | null = null) => {
    setErrors(fields);
    setFormError(form);
    const first = Object.values(fields)[0] ?? form;
    if (first) announce(first);
  };

  const sendCode = () =>
    once(async () => {
      const passwordError = validatePhonePassword(password);
      const checked = validateNewPhone(newPhone, auth.profile?.phone ?? null);
      const phoneError = 'error' in checked ? checked.error : undefined;
      if (passwordError || phoneError || !('phone' in checked)) {
        return fail({ password: passwordError ?? undefined, newPhone: phoneError });
      }
      const result = await repository.requestPhoneChange({ password, newPhone: checked.phone });
      if (result.ok) {
        setPassword('');
        setCode('');
        setErrors({});
        setSentTo(result.data.phone);
        setStep('code');
        return;
      }
      const { code: errorCode, message } = result.error;
      if (errorCode === 'WRONG_PASSWORD') {
        setPassword('');
        return fail({ password: message });
      }
      if (NUMBER_ERRORS.includes(errorCode)) return fail({ newPhone: message });
      fail({}, message);
    });

  const confirm = () =>
    once(async () => {
      if (!sentTo) return;
      const codeError = validatePhoneCode(code);
      if (codeError) return fail({ code: codeError });
      const result = await repository.confirmPhoneChange({ newPhone: sentTo, code });
      if (result.ok) {
        auth.updateProfile({ phone: result.data.phone });
        onChanged(result.data.phone);
        return;
      }
      if (result.error.code === 'CODE_INVALID') {
        setCode('');
        return fail({ code: result.error.message });
      }
      fail({}, result.error.message);
    });

  /** Resolves true when a new code went out, so the countdown can restart. */
  const resend = async (): Promise<boolean> => {
    if (!sentTo || running.current) return false;
    let isSent = false;
    await once(async () => {
      setErrors({});
      const result = await repository.resendPhoneChange(sentTo);
      if (!result.ok) return fail({}, result.error.message);
      isSent = true;
      setNotice(NEW_CODE_SENT);
      announce(NEW_CODE_SENT);
    });
    return isSent;
  };

  const chooseDifferentNumber = () => {
    if (running.current) return;
    setStep('details');
    setPassword('');
    setCode('');
    setSentTo(null);
    setErrors({});
    setFormError(null);
    setNotice(null);
  };

  return {
    step,
    password,
    setPassword,
    newPhone,
    setNewPhone,
    code,
    setCode,
    sentTo,
    errors,
    formError,
    notice,
    isBusy,
    sendCode: () => void sendCode(),
    confirm: () => void confirm(),
    resend,
    chooseDifferentNumber,
  };
}

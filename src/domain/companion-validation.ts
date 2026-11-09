import { normalizePhMobile } from '@/lib/phone';

export const INVITE_PHONE_EMPTY = 'Enter their mobile number.';
export const INVITE_PHONE_INVALID = 'Enter a Philippine mobile number, like 0917 555 0134.';

/** The invite form's number: E.164, or the message to show (checked before any request). */
export function validateInvitePhone(input: string): { phone: string } | { error: string } {
  if (input.trim().length === 0) return { error: INVITE_PHONE_EMPTY };
  const phone = normalizePhMobile(input);
  return phone ? { phone } : { error: INVITE_PHONE_INVALID };
}

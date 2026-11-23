import { normalizePhMobile } from '@/lib/phone';

import { resetError } from './password-reset-errors';
import type { PasswordResetRepository, ResetResult } from './password-reset-repository';

/** The code every number "receives" in mock mode. */
export const MOCK_RESET_CODE = '123456';
const MIN_PASSWORD = 8;

/** Mock-mode "Forgot password?" (it-16 D3): any number, code 123456, nothing stored. */
export class MockPasswordResetRepository implements PasswordResetRepository {
  private verified: string | null = null;

  async requestCode(phone: string): Promise<ResetResult<null>> {
    this.verified = null;
    return normalizePhMobile(phone) ? { ok: true, data: null } : resetError('UNKNOWN', 'request');
  }

  async verifyCode(phone: string, code: string): Promise<ResetResult<null>> {
    this.verified = null;
    const e164 = normalizePhMobile(phone);
    if (!e164 || code !== MOCK_RESET_CODE) return resetError('CODE_INVALID', 'verify');
    this.verified = e164;
    return { ok: true, data: null };
  }

  async setPassword(password: string): Promise<ResetResult<{ phone: string }>> {
    const phone = this.verified;
    if (!phone) return resetError('NO_CODE_SESSION', 'password');
    if (password.length < MIN_PASSWORD) return resetError('WEAK_PASSWORD', 'password');
    this.verified = null;
    return { ok: true, data: { phone } };
  }

  async cancel(): Promise<void> {
    this.verified = null;
  }
}

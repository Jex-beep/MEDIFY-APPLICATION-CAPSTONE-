import type { SupabaseClient } from '@supabase/supabase-js';

import { normalizePhMobile } from '@/lib/phone';

import { resetError, resetErrorCode } from './password-reset-errors';
import type { PasswordResetRepository, ResetResult } from './password-reset-repository';

/**
 * "Forgot password?" on the sign-in service's own phone code (it-16 D1-D3).
 *
 * Runs on the second, in-memory client (src/lib/supabase/reauth-client.ts): the code session
 * never reaches the app's session storage, AuthProvider never sees it, and closing the app
 * loses it. The new password is sent only to the sign-in service (`updateUser`); this class
 * never calls a database function. Never logs a number, a code or a password.
 */
const NO_ACCOUNT_ANSWERS = new Set([
  'otp_disabled',
  'user_not_found',
  'sms_send_failed',
  'user_banned',
  // it-17 D7: the send-SMS hook timed out. Unknown numbers never reach the hook.
  'hook_timeout',
  'hook_timeout_after_retry',
]);

/** it-17 D7: the auth service answers 500 when the send-SMS hook could not text the code. */
function isFailedHookSend(error: unknown): boolean {
  const { status, name } = error as { status?: unknown; name?: unknown };
  return status === 500 && name !== 'AuthRetryableFetchError';
}
const CODE = /^\d{6}$/;

const ok = <T>(data: T): ResetResult<T> => ({ ok: true, data });

export class SupabasePasswordResetRepository implements PasswordResetRepository {
  private readonly client: () => SupabaseClient;
  /** The number whose code was verified on the second client; null when none is held. */
  private verified: string | null = null;

  constructor(client: () => SupabaseClient) {
    this.client = client;
  }

  async requestCode(phone: string): Promise<ResetResult<null>> {
    const e164 = normalizePhMobile(phone);
    if (!e164) return resetError('UNKNOWN', 'request');
    await this.cancel();
    try {
      const { error } = await this.client().auth.signInWithOtp({ phone: e164, options: { shouldCreateUser: false } });
      if (!error) return ok(null);
      // C106: an unknown number, a failed send (by the provider or the it-17 hook) and a banned
      // account all look like a sent code.
      const raw = (error as { code?: unknown }).code;
      if (typeof raw === 'string' && NO_ACCOUNT_ANSWERS.has(raw)) return ok(null);
      if (isFailedHookSend(error)) return ok(null);
      return resetError(resetErrorCode(error), 'request');
    } catch (error) {
      return resetError(resetErrorCode(error), 'request');
    }
  }

  async verifyCode(phone: string, code: string): Promise<ResetResult<null>> {
    const e164 = normalizePhMobile(phone);
    await this.cancel();
    if (!e164 || !CODE.test(code)) return resetError('CODE_INVALID', 'verify');
    try {
      const { data, error } = await this.client().auth.verifyOtp({ phone: e164, token: code, type: 'sms' });
      if (error) return resetError(resetErrorCode(error), 'verify');
      const userId = data.session?.user.id;
      if (!userId) return resetError('CODE_INVALID', 'verify');
      return await this.holdIfAllowed(userId, e164);
    } catch (error) {
      await this.cancel();
      return resetError(resetErrorCode(error), 'verify');
    }
  }

  /**
   * An administrator's deactivation cannot be undone by a reset (same as sign-in). Fails
   * closed: if the account's state cannot be read, the code session is dropped.
   */
  private async holdIfAllowed(userId: string, e164: string): Promise<ResetResult<null>> {
    const { data, error } = await this.client()
      .from('account_status')
      .select('state')
      .eq('account_id', userId)
      .maybeSingle();
    const state = (data as { state?: unknown } | null)?.state;
    if (error || typeof state !== 'string') {
      await this.cancel();
      return resetError(error && resetErrorCode(error) === 'NETWORK' ? 'NETWORK' : 'UNKNOWN', 'verify');
    }
    if (state === 'admin_deactivated') {
      await this.cancel();
      return resetError('ADMIN_DEACTIVATED', 'verify');
    }
    this.verified = e164;
    return ok(null);
  }

  async setPassword(password: string): Promise<ResetResult<{ phone: string }>> {
    const phone = this.verified;
    if (!phone) return resetError('NO_CODE_SESSION', 'password');
    let error: unknown;
    try {
      ({ error } = await this.client().auth.updateUser({ password }));
    } catch (thrown) {
      return resetError(resetErrorCode(thrown), 'password');
    }
    if (error) {
      const code = resetErrorCode(error);
      if (code === 'NO_CODE_SESSION') await this.cancel();
      return resetError(code, 'password');
    }
    this.verified = null;
    await this.endEverySession();
    return ok({ phone });
  }

  /** The password has changed: end every session of the account, on every device. */
  private async endEverySession(): Promise<void> {
    try {
      const { error } = await this.client().auth.signOut({ scope: 'global' });
      if (!error) return;
    } catch {
      // Fall through: the code session is dropped locally all the same.
    }
    await this.cancel();
  }

  async cancel(): Promise<void> {
    this.verified = null;
    try {
      await this.client().auth.signOut({ scope: 'local' });
    } catch {
      // Nothing to drop, or offline: the in-memory session goes with the app.
    }
  }
}

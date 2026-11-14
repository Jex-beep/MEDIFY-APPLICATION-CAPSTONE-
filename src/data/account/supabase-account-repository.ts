import type { SupabaseClient } from '@supabase/supabase-js';

import { normalizePhMobile } from '@/lib/phone';

import { isGatewayError } from '../supabase/gateway';
import { date, isRow, nullableStr, str } from '../supabase/row-guards';
import { runRequest } from '../supabase/supabase-gateway';

import { accountError, accountErrorFromAuth, accountErrorFromDb } from './account-errors';
import type {
  AccountAction,
  AccountDetails,
  AccountRepository,
  AccountResult,
} from './account-repository';

/** A throwaway client for a password re-entry (src/lib/supabase/reauth-client.ts). */
export type ReauthFactory = () => SupabaseClient;

const fail = <T>(code: Parameters<typeof accountError>[0], action: AccountAction): AccountResult<T> => ({
  ok: false,
  error: accountError(code, action),
});

interface Me {
  userId: string;
  phone: string;
}

const PHONE_CODE = /^\d{6}$/;

/**
 * My Account on Supabase (it-7 D2-D4). The password only ever goes to GoTrue (/auth/v1): it is
 * never an RPC argument (NFR-16). A deletion request, a password change and a number change first
 * sign in again on a throwaway client; request_my_deletion then runs there, so it sees a fresh
 * password session.
 */
export class SupabaseAccountRepository implements AccountRepository {
  private readonly client: SupabaseClient;
  private readonly reauth: ReauthFactory;

  constructor(client: SupabaseClient, reauth: ReauthFactory) {
    this.client = client;
    this.reauth = reauth;
  }

  async updateDetails(input: AccountDetails): Promise<AccountResult<AccountDetails>> {
    const result = await runRequest(
      this.client.rpc('update_my_profile', { p_display_name: input.displayName, p_email: input.email }),
    );
    if (isGatewayError(result)) return { ok: false, error: accountErrorFromDb(result.error, 'details') };
    const row = isRow(result.data) ? result.data : null;
    const displayName = row ? str(row, 'display_name') : undefined;
    const email = row ? nullableStr(row, 'email') : undefined;
    if (!displayName || email === undefined) return fail('UNKNOWN', 'details');
    return { ok: true, data: { displayName, email: email === '' ? null : email } };
  }

  /**
   * C52: the current password is checked by signing in with it on the throwaway client (same
   * user id), because GoTrue skips its own current_password check for a session that began with
   * an SMS code, which is how every new account starts. current_password is still sent, so GoTrue
   * checks it too whenever it can (require_current_password in config.toml).
   */
  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<AccountResult<null>> {
    return this.withReauth(input.currentPassword, 'password', async () => {
      try {
        const { error } = await this.client.auth.updateUser({
          password: input.newPassword,
          current_password: input.currentPassword,
        });
        return error ? { ok: false, error: accountErrorFromAuth(error, 'password') } : { ok: true, data: null };
      } catch (error) {
        return { ok: false, error: accountErrorFromAuth(error, 'password') };
      }
    });
  }

  async deactivate(): Promise<AccountResult<null>> {
    const result = await runRequest(this.client.rpc('deactivate_my_account'));
    if (isGatewayError(result)) return { ok: false, error: accountErrorFromDb(result.error, 'deactivate') };
    return { ok: true, data: null };
  }

  async requestDeletion(password: string): Promise<AccountResult<{ deletionDueAt: Date | null }>> {
    return this.withReauth(password, 'delete', async (reauth) => {
      const result = await runRequest(reauth.rpc('request_my_deletion'));
      if (isGatewayError(result)) return { ok: false, error: accountErrorFromDb(result.error, 'delete') };
      const row = isRow(result.data) ? result.data : null;
      return { ok: true, data: { deletionDueAt: row ? (date(row, 'deletion_due_at') ?? null) : null } };
    });
  }

  /**
   * FR-03, it-9 D9. The auth service changes a number for any valid session, so the password
   * is checked here first with a fresh sign-in (C71). It then texts a code to the new number;
   * the number itself changes only in confirmPhoneChange. The current number is read from the
   * server: a session on this device may still carry a number changed on another device, and
   * the auth service accepts "change to my own number" silently, with no code.
   */
  async requestPhoneChange(input: { password: string; newPhone: string }): Promise<AccountResult<{ phone: string }>> {
    const phone = normalizePhMobile(input.newPhone);
    if (!phone) return fail('INVALID', 'phone');
    let me: Me | null;
    try {
      const { data, error } = await this.client.auth.getUser();
      if (error) return { ok: false, error: accountErrorFromAuth(error, 'phone') };
      me = data.user?.id && data.user.phone ? { userId: data.user.id, phone: data.user.phone } : null;
    } catch (error) {
      return { ok: false, error: accountErrorFromAuth(error, 'phone') };
    }
    if (!me) return fail('SIGNED_OUT', 'phone');
    if (normalizePhMobile(me.phone) === phone) return fail('SAME_PHONE', 'phone');
    return this.withReauth(
      input.password,
      'phone',
      async () => {
        try {
          const { error } = await this.client.auth.updateUser({ phone });
          return error ? { ok: false, error: accountErrorFromAuth(error, 'phone') } : { ok: true, data: { phone } };
        } catch (error) {
          return { ok: false, error: accountErrorFromAuth(error, 'phone') };
        }
      },
      me,
    );
  }

  /** The code texted to the new number. Only a right code changes the number (GoTrue checks it). */
  async confirmPhoneChange(input: { newPhone: string; code: string }): Promise<AccountResult<{ phone: string }>> {
    const phone = normalizePhMobile(input.newPhone);
    if (!phone) return fail('INVALID', 'phone');
    if (!PHONE_CODE.test(input.code)) return fail('CODE_INVALID', 'phone');
    const me = await this.currentUser();
    if (!me) return fail('SIGNED_OUT', 'phone');
    try {
      const { data, error } = await this.client.auth.verifyOtp({ phone, token: input.code, type: 'phone_change' });
      if (error) return { ok: false, error: accountErrorFromAuth(error, 'phone') };
      // The answer must be about this account; anything else is never reported as a change.
      if (data.user?.id !== me.userId) return fail('UNKNOWN', 'phone');
      // The answer normally brings a session with the new number. If not, refresh (best effort),
      // so a later password re-entry signs in with the new number.
      if (normalizePhMobile(data.session?.user.phone ?? '') !== phone) {
        await this.client.auth.refreshSession().catch(() => undefined);
      }
      return { ok: true, data: { phone } };
    } catch (error) {
      return { ok: false, error: accountErrorFromAuth(error, 'phone') };
    }
  }

  async resendPhoneChange(newPhone: string): Promise<AccountResult<null>> {
    const phone = normalizePhMobile(newPhone);
    if (!phone) return fail('INVALID', 'phone');
    try {
      const { error } = await this.client.auth.resend({ type: 'phone_change', phone });
      return error ? { ok: false, error: accountErrorFromAuth(error, 'phone') } : { ok: true, data: null };
    } catch (error) {
      return { ok: false, error: accountErrorFromAuth(error, 'phone') };
    }
  }

  /**
   * Signs in again with the password on the throwaway client, checks it is this account, runs
   * `work`, and always signs the throwaway client out. The password goes only to /auth/v1.
   */
  private async withReauth<T>(
    password: string,
    action: AccountAction,
    work: (reauth: SupabaseClient) => Promise<AccountResult<T>>,
    known?: Me,
  ): Promise<AccountResult<T>> {
    const me = known ?? (await this.currentUser());
    if (!me) return fail('SIGNED_OUT', action);
    const reauth = this.reauth();
    try {
      const { data, error } = await reauth.auth.signInWithPassword({ phone: me.phone, password });
      if (error || !data.session) return { ok: false, error: accountErrorFromAuth(error ?? {}, action) };
      // The number must still be this account's: anything else reads as a wrong password.
      if (data.session.user.id !== me.userId) return fail('WRONG_PASSWORD', action);
      return await work(reauth);
    } catch (error) {
      return { ok: false, error: accountErrorFromAuth(error, action) };
    } finally {
      await reauth.auth.signOut({ scope: 'local' }).catch(() => undefined);
    }
  }

  private async currentUser(): Promise<Me | null> {
    try {
      const { data } = await this.client.auth.getSession();
      const user = data.session?.user;
      return user?.id && user.phone ? { userId: user.id, phone: user.phone } : null;
    } catch {
      return null;
    }
  }
}

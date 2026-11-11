import type { SupabaseClient } from '@supabase/supabase-js';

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

/**
 * My Account on Supabase (it-7 D2-D4). The password only ever goes to GoTrue (/auth/v1): it is
 * never an RPC argument (NFR-16). A deletion request and a password change first sign in again
 * on a throwaway client; request_my_deletion then runs there, so it sees a fresh password session.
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
   * Signs in again with the password on the throwaway client, checks it is this account, runs
   * `work`, and always signs the throwaway client out. The password goes only to /auth/v1.
   */
  private async withReauth<T>(
    password: string,
    action: AccountAction,
    work: (reauth: SupabaseClient) => Promise<AccountResult<T>>,
  ): Promise<AccountResult<T>> {
    const me = await this.currentUser();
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

  private async currentUser(): Promise<{ userId: string; phone: string } | null> {
    try {
      const { data } = await this.client.auth.getSession();
      const user = data.session?.user;
      return user?.id && user.phone ? { userId: user.id, phone: user.phone } : null;
    } catch {
      return null;
    }
  }
}

import type { Session, SupabaseClient } from '@supabase/supabase-js';

import { normalizePhMobile } from '@/lib/phone';
import { keepUntilFrom } from '@/domain/keep-until';
import { setRememberMe } from '@/lib/supabase/session-storage';

import type { Result } from '../types';

import { authErrorCode } from './auth-errors';
import type {
  AccountProfile,
  AccountState,
  AuthErrorCode,
  AuthRepository,
  AuthSession,
} from './auth-repository';

/**
 * GoTrue phone + password accounts (plan D11). Thin: the rules live in GoTrue and the database.
 * Covered by the integration test (excluded from unit coverage). Never logs a phone or token.
 */
const STATES: Readonly<Record<string, AccountState>> = {
  active: 'active',
  deactivated: 'deactivated',
  deletion_requested: 'deletionRequested',
  admin_deactivated: 'adminDeactivated',
};

type AuthResult<T> = Result<T, AuthErrorCode>;

const fail = <T>(code: AuthErrorCode): AuthResult<T> => ({
  ok: false,
  error: { code, message: code },
});

function toSession(session: Session | null): AuthSession | null {
  return session ? { userId: session.user.id } : null;
}

export class SupabaseAuthRepository implements AuthRepository {
  private readonly client: SupabaseClient;

  constructor(client: SupabaseClient) {
    this.client = client;
  }

  /**
   * Throws when supabase-js reports an error (it-5 D11): a refresh that failed on the network
   * is not a sign-out. A real sign-out is a null session with no error.
   */
  async getSession(): Promise<AuthSession | null> {
    const { data, error } = await this.client.auth.getSession();
    if (error) throw new Error('Could not read the session.');
    return toSession(data.session);
  }

  onSessionChange(listener: (session: AuthSession | null) => void): () => void {
    const { data } = this.client.auth.onAuthStateChange((_event, session) => listener(toSession(session)));
    return () => data.subscription.unsubscribe();
  }

  async signIn(input: { phone: string; password: string; remember: boolean }): Promise<AuthResult<AuthSession>> {
    setRememberMe(input.remember);
    try {
      const { data, error } = await this.client.auth.signInWithPassword({
        phone: input.phone,
        password: input.password,
      });
      if (error || !data.session) return fail(error ? authErrorCode(error) : 'UNKNOWN');
      // A profile that cannot load here is retried by AuthProvider, which shows an error state.
      const profile = await this.getProfile().catch(() => null);
      if (profile?.state === 'adminDeactivated') {
        await this.signOut();
        return fail('ADMIN_DEACTIVATED');
      }
      return { ok: true, data: { userId: data.session.user.id } };
    } catch (error) {
      return fail(authErrorCode(error));
    }
  }

  async signUp(input: { name: string; phone: string; password: string; timezone: string }) {
    try {
      const { error } = await this.client.auth.signUp({
        phone: input.phone,
        password: input.password,
        options: { data: { display_name: input.name.trim(), timezone: input.timezone } },
      });
      return error ? fail<{ phone: string }>(authErrorCode(error)) : { ok: true as const, data: { phone: input.phone } };
    } catch (error) {
      return fail<{ phone: string }>(authErrorCode(error));
    }
  }

  async verifyPhone(phone: string, code: string): Promise<AuthResult<AuthSession>> {
    try {
      const { data, error } = await this.client.auth.verifyOtp({ phone, token: code, type: 'sms' });
      if (error || !data.session) return fail(error ? authErrorCode(error) : 'CODE_INVALID');
      return { ok: true, data: { userId: data.session.user.id } };
    } catch (error) {
      return fail(authErrorCode(error));
    }
  }

  async replaceCodeSession(phone: string, password: string): Promise<boolean> {
    try {
      const { data, error } = await this.client.auth.signInWithPassword({ phone, password });
      if (error || !data.session) return false;
      const ended = await this.client.auth.signOut({ scope: 'others' });
      return !ended.error;
    } catch {
      return false;
    }
  }

  async resendCode(phone: string): Promise<AuthResult<null>> {
    try {
      const { error } = await this.client.auth.resend({ type: 'sms', phone });
      return error ? fail(authErrorCode(error)) : { ok: true, data: null };
    } catch (error) {
      return fail(authErrorCode(error));
    }
  }

  async signOut(): Promise<void> {
    await this.client.auth.signOut({ scope: 'local' });
  }

  async getProfile(): Promise<AccountProfile | null> {
    const { data: auth } = await this.client.auth.getSession();
    const userId = auth.session?.user.id;
    if (!userId) return null;
    const [profile, status, admin] = await Promise.all([
      this.client.from('profiles').select('id, display_name, contact_number, email, timezone').eq('id', userId).maybeSingle(),
      this.client.from('account_status').select('state, deletion_due_at').eq('account_id', userId).maybeSingle(),
      // RLS lets each account read only its own admins row (it-7 D1).
      this.client.from('admins').select('account_id').eq('account_id', userId).maybeSingle(),
    ]);
    if (profile.error || status.error || admin.error) throw new Error('Could not load the account.');
    if (!profile.data || !status.data) throw new Error('The account could not be found.');
    const keepUntil = status.data.state === 'deactivated' ? await this.readKeepUntil() : null;
    return profileFrom(profile.data, status.data, auth.session?.user.phone, admin.data !== null, keepUntil);
  }

  /** The purge date for the reactivation prompt (it-16 D9). Optional: any failure is no date. */
  private async readKeepUntil(): Promise<string | null> {
    try {
      const { data, error } = await this.client.rpc('my_deactivated_keep_until');
      return error ? null : keepUntilFrom(data);
    } catch {
      return null;
    }
  }

  reactivate(): Promise<AuthResult<AccountProfile>> {
    return this.changeStatus('reactivate_my_account');
  }

  cancelDeletion(): Promise<AuthResult<AccountProfile>> {
    return this.changeStatus('cancel_my_deletion');
  }

  private async changeStatus(fn: string): Promise<AuthResult<AccountProfile>> {
    try {
      const { error } = await this.client.rpc(fn);
      if (error) return fail(error.code === 'MDA01' ? 'ADMIN_DEACTIVATED' : authErrorCode(error));
      const profile = await this.getProfile();
      return profile ? { ok: true, data: profile } : fail('UNKNOWN');
    } catch (error) {
      return fail(authErrorCode(error));
    }
  }
}

/**
 * Never fails open: an unknown account state throws rather than reading as 'active', which
 * would hide the "reminders and alerts are off" banner (review round 1).
 */
export function profileFrom(
  profile: {
    id: string;
    display_name: string;
    contact_number: string | null;
    email?: string | null;
    timezone?: string | null;
  },
  status: { state: string; deletion_due_at: string | null },
  sessionPhone: string | undefined,
  isAdmin = false,
  keepUntil: unknown = null,
): AccountProfile {
  const state = STATES[status.state];
  if (!state) throw new Error('Unknown account state.');
  const phoneSource = profile.contact_number ?? sessionPhone ?? '';
  const due = status.deletion_due_at ? new Date(status.deletion_due_at) : null;
  return {
    id: profile.id,
    displayName: profile.display_name,
    phone: normalizePhMobile(phoneSource),
    state,
    deletionDueAt: due && !Number.isNaN(due.getTime()) ? due : null,
    email: typeof profile.email === 'string' && profile.email !== '' ? profile.email : null,
    isAdmin: isAdmin === true,
    timezone: typeof profile.timezone === 'string' && profile.timezone.trim() !== '' ? profile.timezone : null,
    keepUntil: state === 'deactivated' ? keepUntilFrom(keepUntil) : null,
  };
}

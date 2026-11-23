/**
 * "Forgot password?" against the local Supabase stack (iteration 16, D1-D3): an unknown number
 * gets the same answer as a registered one, a wrong code changes nothing, the right code lets
 * the new password be set, the old password then fails, and a session signed in before the
 * reset is ended everywhere.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... MEDIFY_INT=1 npm run test:int
 *
 * Uses 0917 000 0019 (in supabase/config.toml test_otp: always code 123456, never texted) and
 * 0917 000 0020 (no account). The service key creates and removes the account; without it the
 * suite is skipped (its name says why). The key is read from the shell only.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { SupabasePasswordResetRepository } from '../../src/data/auth/supabase-password-reset-repository';

const url = process.env['EXPO_PUBLIC_SUPABASE_URL'] || undefined;
const anonKey = process.env['EXPO_PUBLIC_SUPABASE_ANON_KEY'] || undefined;
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey && serviceKey);
const describeInt = isEnabled ? describe : describe.skip;
const SUITE = serviceKey
  ? 'Password reset by code on the local Supabase stack'
  : 'Password reset by code on the local Supabase stack (skipped: set SUPABASE_SERVICE_ROLE_KEY)';

const PHONE = '+639170000019';
const UNKNOWN_PHONE = '+639170000020';
const OLD_PASSWORD = 'integration-old-pw';
const NEW_PASSWORD = 'integration-new-pw';

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function removeAccount(): Promise<void> {
  if (!serviceKey) return;
  const admin = newClient(serviceKey);
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 });
  const leftovers = (data?.users ?? []).filter((u) => u.phone === PHONE.slice(1));
  await Promise.all(leftovers.map((u) => admin.auth.admin.deleteUser(u.id)));
}

describeInt(SUITE, () => {
  beforeAll(async () => {
    await removeAccount();
    const { error } = await newClient(serviceKey).auth.admin.createUser({
      phone: PHONE,
      password: OLD_PASSWORD,
      phone_confirm: true,
      user_metadata: { display_name: 'Reset Test', timezone: 'Asia/Manila' },
    });
    if (error) throw error;
  });

  afterAll(removeAccount);

  it('resets the password with the code and ends the earlier session', async () => {
    const before = newClient();
    const signedIn = await before.auth.signInWithPassword({ phone: PHONE, password: OLD_PASSWORD });
    expect(signedIn.error).toBeNull();
    const refreshToken = signedIn.data.session?.refresh_token ?? '';

    const second = newClient();
    const repo = new SupabasePasswordResetRepository(() => second);

    expect(await repo.requestCode('0917 000 0020')).toEqual({ ok: true, data: null });
    expect(await repo.requestCode(UNKNOWN_PHONE)).toEqual({ ok: true, data: null });
    expect(await repo.requestCode('09170000019')).toEqual({ ok: true, data: null });
    expect(await repo.verifyCode(PHONE, '000000')).toMatchObject({ ok: false, error: { code: 'CODE_INVALID' } });
    expect(await repo.setPassword(NEW_PASSWORD)).toMatchObject({ ok: false, error: { code: 'NO_CODE_SESSION' } });

    expect(await repo.verifyCode(PHONE, '123456')).toEqual({ ok: true, data: null });
    expect(await repo.setPassword(NEW_PASSWORD)).toEqual({ ok: true, data: { phone: PHONE } });

    const old = await newClient().auth.signInWithPassword({ phone: PHONE, password: OLD_PASSWORD });
    expect(old.error).not.toBeNull();
    const fresh = await newClient().auth.signInWithPassword({ phone: PHONE, password: NEW_PASSWORD });
    expect(fresh.error).toBeNull();
    // The session from before the reset can no longer be refreshed.
    const refreshed = await newClient().auth.refreshSession({ refresh_token: refreshToken });
    expect(refreshed.error).not.toBeNull();
  });
});

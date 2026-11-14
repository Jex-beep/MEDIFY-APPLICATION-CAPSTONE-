/**
 * Changing the mobile number against the local Supabase stack (iteration 9, D9): the password is
 * checked before any code is sent, a wrong code changes nothing, the right code moves
 * profiles.contact_number and the sign-in number, a registered number is refused, and an active
 * pairing is untouched.
 *
 *   SUPABASE_SERVICE_ROLE_KEY=... MEDIFY_INT=1 npm run test:int
 *
 * Uses 0917 000 0021 (the account), 0022 (its new number) and 0023 (its companion). Needs the
 * seed (Rosa, 0917 000 0001, is the "registered number") and the service key to clean up; without
 * the key the suite is skipped (its name says why). The key is read from the shell only.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import { SupabaseAccountRepository } from '../../src/data/account/supabase-account-repository';
import { authErrorCode } from '../../src/data/auth/auth-errors';

const url = process.env['EXPO_PUBLIC_SUPABASE_URL'] || undefined;
const anonKey = process.env['EXPO_PUBLIC_SUPABASE_ANON_KEY'] || undefined;
const serviceKey = process.env['SUPABASE_SERVICE_ROLE_KEY'];
const isEnabled = process.env['MEDIFY_INT'] === '1' && Boolean(url && anonKey && serviceKey);
const describeInt = isEnabled ? describe : describe.skip;
const SUITE = serviceKey
  ? 'Changing the mobile number on the local Supabase stack'
  : 'Changing the mobile number on the local Supabase stack (skipped: set SUPABASE_SERVICE_ROLE_KEY)';

const OLD_PHONE = '+639170000021';
const NEW_PHONE = '+639170000022';
const COMPANION_PHONE = '+639170000023';
const REGISTERED_PHONE = '+639170000001';
const PASSWORD = 'integration-test-pw';

function newClient(key: string = anonKey ?? ''): SupabaseClient {
  return createClient(url ?? '', key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

async function removeLeftovers(): Promise<void> {
  if (!serviceKey) return;
  const admin = newClient(serviceKey);
  const { data } = await admin.auth.admin.listUsers({ perPage: 200 });
  const phones = [OLD_PHONE, NEW_PHONE, COMPANION_PHONE].map((p) => p.slice(1));
  const leftovers = (data?.users ?? []).filter((u) => phones.includes(u.phone ?? ''));
  await Promise.all(leftovers.map((u) => admin.auth.admin.deleteUser(u.id)));
}

async function signUp(client: SupabaseClient, phone: string, name: string): Promise<string> {
  const created = await client.auth.signUp({
    phone,
    password: PASSWORD,
    options: { data: { display_name: name, timezone: 'Asia/Manila' } },
  });
  expect(created.error).toBeNull();
  const verified = await client.auth.verifyOtp({ phone, token: '123456', type: 'sms' });
  expect(verified.error).toBeNull();
  return verified.data.user?.id ?? '';
}

const signInError = async (phone: string) => (await newClient().auth.signInWithPassword({ phone, password: PASSWORD })).error;

describeInt(SUITE, () => {
  const a = newClient();
  const b = newClient();
  // describe.skip still runs this body: only make the service client when there is a key.
  const service = serviceKey ? newClient(serviceKey) : a;
  const repo = new SupabaseAccountRepository(a, () => newClient());
  let aId = '';

  const contactNumber = async () =>
    (await a.from('profiles').select('contact_number').eq('id', aId).single()).data?.contact_number;
  const pendingPhone = async () => (await service.auth.admin.getUserById(aId)).data.user?.new_phone ?? '';
  const companionNames = async () => JSON.stringify((await a.rpc('my_pairings')).data);

  beforeAll(removeLeftovers);
  afterAll(removeLeftovers);

  it('1. the account signs up and pairs with a companion', async () => {
    aId = await signUp(a, OLD_PHONE, 'IntPhone A');
    await signUp(b, COMPANION_PHONE, 'IntPhone B');
    const invited = await a.rpc('invite_companion', { p_phone: '0917 000 0023' });
    expect(invited.error).toBeNull();
    expect((await b.rpc('accept_pairing', { p_id: invited.data.id })).error).toBeNull();
    expect(await companionNames()).toContain('IntPhone B');
    expect(await contactNumber()).toBe(OLD_PHONE.slice(1));
  });

  it('2. a wrong password is refused before any code is sent', async () => {
    const refused = await repo.requestPhoneChange({ password: 'not-the-password', newPhone: NEW_PHONE });
    expect(refused.ok || refused.error.code).toBe('WRONG_PASSWORD');
    expect(await pendingPhone()).toBe('');
  });

  it('3. the same number and a registered number are refused; nothing is pending', async () => {
    const same = await repo.requestPhoneChange({ password: PASSWORD, newPhone: '0917 000 0021' });
    expect(same.ok || same.error.code).toBe('SAME_PHONE');
    const taken = await repo.requestPhoneChange({ password: PASSWORD, newPhone: REGISTERED_PHONE });
    expect(taken.ok || taken.error.code).toBe('PHONE_TAKEN');
    expect(await pendingPhone()).toBe('');
  });

  it('4. the right password sends the code; the number has not changed yet', async () => {
    expect(await repo.requestPhoneChange({ password: PASSWORD, newPhone: '0917 000 0022' })).toEqual({
      ok: true,
      data: { phone: NEW_PHONE },
    });
    expect(await pendingPhone()).toBe(NEW_PHONE.slice(1));
    expect(await contactNumber()).toBe(OLD_PHONE.slice(1));
    expect(authErrorCode(await signInError(NEW_PHONE))).toBe('INVALID_CREDENTIALS');
    expect(await signInError(OLD_PHONE)).toBeNull();
  });

  it('5. a wrong code leaves the number unchanged', async () => {
    const wrong = await repo.confirmPhoneChange({ newPhone: NEW_PHONE, code: '000000' });
    expect(wrong.ok || wrong.error.code).toBe('CODE_INVALID');
    expect(await contactNumber()).toBe(OLD_PHONE.slice(1));
    expect(await signInError(OLD_PHONE)).toBeNull();
  });

  it('6. the right code changes the number: the profile follows and the session carries it', async () => {
    expect(await repo.confirmPhoneChange({ newPhone: NEW_PHONE, code: '123456' })).toEqual({
      ok: true,
      data: { phone: NEW_PHONE },
    });
    expect(await contactNumber()).toBe(NEW_PHONE.slice(1));
    expect((await a.auth.getSession()).data.session?.user.phone).toBe(NEW_PHONE.slice(1));
    expect((await a.auth.getSession()).data.session?.user.id).toBe(aId);
  });

  it('7. sign-in works with the new number and fails with the old one', async () => {
    expect(await signInError(NEW_PHONE)).toBeNull();
    expect(authErrorCode(await signInError(OLD_PHONE))).toBe('INVALID_CREDENTIALS');
  });

  it('8. the active pairing still lists its companion, and a password re-entry uses the new number', async () => {
    expect(await companionNames()).toContain('IntPhone B');
    const again = await repo.requestPhoneChange({ password: PASSWORD, newPhone: NEW_PHONE });
    expect(again.ok || again.error.code).toBe('SAME_PHONE');
    const refused = await repo.requestPhoneChange({ password: 'not-the-password', newPhone: OLD_PHONE });
    expect(refused.ok || refused.error.code).toBe('WRONG_PASSWORD');
  });

  it('9. the spent code cannot be used again', async () => {
    const reused = await repo.confirmPhoneChange({ newPhone: NEW_PHONE, code: '123456' });
    expect(reused.ok || reused.error.code).toBe('CODE_INVALID');
    expect(await contactNumber()).toBe(NEW_PHONE.slice(1));
  });
});

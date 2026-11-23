import type { SupabaseClient } from '@supabase/supabase-js';

import { profileFrom, SupabaseAuthRepository } from './supabase-auth-repository';

const row = { id: 'u1', display_name: 'Ana Reyes', contact_number: '639170000003' };

describe('profileFrom (review round 1: never fail open)', () => {
  it('maps every known state and the phone', () => {
    expect(profileFrom(row, { state: 'deactivated', deletion_due_at: null }, undefined)).toEqual({
      id: 'u1',
      displayName: 'Ana Reyes',
      phone: '+639170000003',
      state: 'deactivated',
      deletionDueAt: null,
      email: null,
      isAdmin: false,
      timezone: null,
      keepUntil: null,
    });
    const due = profileFrom(row, { state: 'deletion_requested', deletion_due_at: '2026-11-29T00:00:00Z' }, undefined);
    expect(due.state).toBe('deletionRequested');
    expect(due.deletionDueAt?.toISOString()).toBe('2026-11-29T00:00:00.000Z');
    expect(profileFrom(row, { state: 'admin_deactivated', deletion_due_at: null }, undefined).state).toBe('adminDeactivated');
    expect(profileFrom({ ...row, contact_number: null }, { state: 'active', deletion_due_at: null }, '639170000009').phone).toBe(
      '+639170000009',
    );
  });

  it('reads the optional email and the admin flag (it-7), failing closed', () => {
    const active = { state: 'active', deletion_due_at: null };
    const withEmail = profileFrom({ ...row, email: 'ana@example.com' }, active, undefined, true);
    expect(withEmail.email).toBe('ana@example.com');
    expect(withEmail.isAdmin).toBe(true);
    expect(profileFrom({ ...row, email: '' }, active, undefined).email).toBeNull();
    expect(profileFrom(row, active, undefined).isAdmin).toBe(false);
    expect(() => profileFrom(row, { state: 'banned', deletion_due_at: null }, undefined, true)).toThrow();
  });

  it('reads the timezone (it-8 D1): a non-empty string, otherwise null', () => {
    const active = { state: 'active', deletion_due_at: null };
    expect(profileFrom({ ...row, timezone: 'Asia/Manila' }, active, undefined).timezone).toBe('Asia/Manila');
    expect(profileFrom({ ...row, timezone: '  ' }, active, undefined).timezone).toBeNull();
    expect(profileFrom({ ...row, timezone: null }, active, undefined).timezone).toBeNull();
  });

  it('keeps the purge date (it-16 D9) only for a deactivated account, and only a real day', () => {
    const deactivated = { state: 'deactivated', deletion_due_at: null };
    expect(profileFrom(row, deactivated, undefined, false, '2027-12-14').keepUntil).toBe('2027-12-14');
    expect(profileFrom(row, deactivated, undefined, false, '2027-02-30').keepUntil).toBeNull();
    expect(profileFrom(row, deactivated, undefined, false, 20271214).keepUntil).toBeNull();
    expect(profileFrom(row, { state: 'active', deletion_due_at: null }, undefined, false, '2027-12-14').keepUntil).toBeNull();
  });

  it('throws on an unknown state instead of reading it as active', () => {
    expect(() => profileFrom(row, { state: 'suspended', deletion_due_at: null }, undefined)).toThrow();
  });
});

describe('SupabaseAuthRepository.getSession (it-5 D11)', () => {
  const repoWith = (result: unknown) =>
    new SupabaseAuthRepository({ auth: { getSession: async () => result } } as unknown as SupabaseClient);

  it('throws when supabase-js returns an error, so a failed refresh is not a sign-out', async () => {
    await expect(repoWith({ data: { session: null }, error: new Error('fetch failed') }).getSession()).rejects.toThrow();
  });

  it('a null session with no error is signed out; a session gives its user id', async () => {
    await expect(repoWith({ data: { session: null }, error: null }).getSession()).resolves.toBeNull();
    await expect(repoWith({ data: { session: { user: { id: 'u1' } } }, error: null }).getSession()).resolves.toEqual({ userId: 'u1' });
  });
});

describe('SupabaseAuthRepository.getProfile reads the purge date (it-16 D9)', () => {
  function clientWith(state: string, rpc: jest.Mock) {
    const table = (data: unknown) => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data, error: null }) }) }),
    });
    const tables: Record<string, unknown> = {
      profiles: { ...row, email: null, timezone: 'Asia/Manila' },
      account_status: { state, deletion_due_at: null },
      admins: null,
    };
    return {
      auth: { getSession: async () => ({ data: { session: { user: { id: 'u1', phone: '639170000003' } } }, error: null }) },
      from: (name: string) => table(tables[name]),
      rpc,
    } as unknown as SupabaseClient;
  }

  it('asks for the date only when the account is deactivated', async () => {
    const rpc = jest.fn().mockResolvedValue({ data: '2027-12-14', error: null });
    const profile = await new SupabaseAuthRepository(clientWith('deactivated', rpc)).getProfile();
    expect(rpc).toHaveBeenCalledWith('my_deactivated_keep_until');
    expect(profile?.keepUntil).toBe('2027-12-14');

    const notAsked = jest.fn();
    const active = await new SupabaseAuthRepository(clientWith('active', notAsked)).getProfile();
    expect(notAsked).not.toHaveBeenCalled();
    expect(active?.keepUntil).toBeNull();
  });

  it('a failed or empty answer gives no date, never an error', async () => {
    const failed = jest.fn().mockResolvedValue({ data: null, error: { code: '42501' } });
    expect((await new SupabaseAuthRepository(clientWith('deactivated', failed)).getProfile())?.keepUntil).toBeNull();
    const thrown = jest.fn().mockRejectedValue(new Error('network'));
    const profile = await new SupabaseAuthRepository(clientWith('deactivated', thrown)).getProfile();
    expect(profile?.state).toBe('deactivated');
    expect(profile?.keepUntil).toBeNull();
  });
});

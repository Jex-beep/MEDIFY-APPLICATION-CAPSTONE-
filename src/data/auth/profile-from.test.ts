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

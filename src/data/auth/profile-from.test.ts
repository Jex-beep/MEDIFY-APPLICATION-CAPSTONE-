import { profileFrom } from './supabase-auth-repository';

const row = { id: 'u1', display_name: 'Ana Reyes', contact_number: '639170000003' };

describe('profileFrom (review round 1: never fail open)', () => {
  it('maps every known state and the phone', () => {
    expect(profileFrom(row, { state: 'deactivated', deletion_due_at: null }, undefined)).toEqual({
      id: 'u1',
      displayName: 'Ana Reyes',
      phone: '+639170000003',
      state: 'deactivated',
      deletionDueAt: null,
    });
    const due = profileFrom(row, { state: 'deletion_requested', deletion_due_at: '2026-11-29T00:00:00Z' }, undefined);
    expect(due.state).toBe('deletionRequested');
    expect(due.deletionDueAt?.toISOString()).toBe('2026-11-29T00:00:00.000Z');
    expect(profileFrom(row, { state: 'admin_deactivated', deletion_due_at: null }, undefined).state).toBe('adminDeactivated');
    expect(profileFrom({ ...row, contact_number: null }, { state: 'active', deletion_due_at: null }, '639170000009').phone).toBe(
      '+639170000009',
    );
  });

  it('throws on an unknown state instead of reading it as active', () => {
    expect(() => profileFrom(row, { state: 'suspended', deletion_due_at: null }, undefined)).toThrow();
  });
});

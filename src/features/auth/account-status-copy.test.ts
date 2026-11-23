import type { AccountProfile } from '@/data/auth/auth-repository';

import { statusCopy } from './account-status-copy';

const base: AccountProfile = {
  id: 'u1',
  displayName: 'Rosa',
  phone: '+639170000001',
  state: 'deactivated',
  deletionDueAt: null,
  email: null,
  isAdmin: false,
  timezone: 'Asia/Manila',
};

describe('statusCopy, deactivated (it-16 D9)', () => {
  it('states the purge date when it is known', () => {
    const copy = statusCopy({ ...base, keepUntil: '2027-12-14' });
    expect(copy?.body).toBe(
      'Your account is deactivated. If it stays deactivated, it and all its records will be permanently deleted after 14 December 2027. Reactivate it to keep it and to start your reminders and any companion alerts again.',
    );
    expect(copy?.banner).toBe(
      'Your account is deactivated, so reminders and companion alerts are off. It will be permanently deleted after 14 December 2027 unless you reactivate it.',
    );
    expect(copy?.action).toBe('Reactivate account');
  });

  it.each([undefined, null, 'not-a-day', '2027-02-30'])('keeps the dateless wording for keepUntil %p', (keepUntil) => {
    const copy = statusCopy({ ...base, keepUntil });
    expect(copy?.body).toBe(
      'Your account is deactivated. Reactivate it to start your reminders and any companion alerts again.',
    );
    expect(copy?.banner).toBe('Your account is deactivated, so reminders and companion alerts are off.');
  });

  it('is null for an active account', () => {
    expect(statusCopy({ ...base, state: 'active', keepUntil: '2027-12-14' })).toBeNull();
  });
});

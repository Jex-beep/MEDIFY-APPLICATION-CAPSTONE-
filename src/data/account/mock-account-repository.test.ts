import { MOCK_ADMIN_PROFILE, MockAuthStore } from '../auth/mock-auth-repository';

import { MOCK_PASSWORD, MockAccountRepository } from './mock-account-repository';

const clock = { now: () => new Date(2026, 10, 15, 9, 0) };

describe('MockAccountRepository (it-7 D5)', () => {
  it('keeps the saved details in the signed-in profile', async () => {
    const store = new MockAuthStore();
    const repo = new MockAccountRepository(store, clock);
    expect(await repo.updateDetails({ displayName: '  Rosa Cruz ', email: 'rosa@example.com' })).toEqual({
      ok: true,
      data: { displayName: 'Rosa Cruz', email: 'rosa@example.com' },
    });
    expect(store.get().displayName).toBe('Rosa Cruz');
    const r = await repo.updateDetails({ displayName: ' ', email: null });
    expect(r.ok || r.error.code).toBe('INVALID');
  });

  it('deactivates once, and refuses while a deletion is requested', async () => {
    const store = new MockAuthStore();
    const repo = new MockAccountRepository(store, clock);
    expect((await repo.deactivate()).ok).toBe(true);
    expect(store.get().state).toBe('deactivated');
    store.update({ state: 'deletionRequested' });
    const r = await repo.deactivate();
    expect(r.ok || r.error.code).toBe('STATE_CHANGED');
  });

  it('asks for deletion only with the demo password, due in 30 days', async () => {
    const store = new MockAuthStore();
    const repo = new MockAccountRepository(store, clock);
    const wrong = await repo.requestDeletion('nope');
    expect(wrong.ok || wrong.error.message).toBe('That password is not right. Try again.');
    expect(store.get().state).toBe('active');
    const ok = await repo.requestDeletion(MOCK_PASSWORD);
    expect(ok).toEqual({ ok: true, data: { deletionDueAt: new Date(2026, 11, 15, 9, 0) } });
    expect(store.get().state).toBe('deletionRequested');
  });

  it('changes the password only with the current one', async () => {
    const repo = new MockAccountRepository(new MockAuthStore(), clock);
    const wrong = await repo.changePassword({ currentPassword: 'x', newPassword: 'new-password' });
    expect(wrong.ok || wrong.error.code).toBe('WRONG_PASSWORD');
    const same = await repo.changePassword({ currentPassword: MOCK_PASSWORD, newPassword: MOCK_PASSWORD });
    expect(same.ok || same.error.code).toBe('SAME_PASSWORD');
    expect((await repo.changePassword({ currentPassword: MOCK_PASSWORD, newPassword: 'new-password' })).ok).toBe(true);
    expect((await repo.requestDeletion('new-password')).ok).toBe(true);
  });

  it('an administrator cannot deactivate or delete here', async () => {
    const repo = new MockAccountRepository(new MockAuthStore(MOCK_ADMIN_PROFILE), clock);
    const d = await repo.deactivate();
    expect(d.ok || d.error.code).toBe('ADMIN_ACCOUNT');
    const r = await repo.requestDeletion(MOCK_PASSWORD);
    expect(r.ok || r.error.code).toBe('ADMIN_ACCOUNT');
  });
});

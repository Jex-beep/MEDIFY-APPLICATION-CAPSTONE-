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

describe('MockAccountRepository: changing the number (it-9 D9)', () => {
  const NEW = '+639170000020';
  const setup = () => {
    const store = new MockAuthStore();
    store.update({ phone: '+639170000001' });
    return { store, repo: new MockAccountRepository(store, clock) };
  };

  it('checks the number, then the password, before any code step', async () => {
    const { repo, store } = setup();
    const invalid = await repo.requestPhoneChange({ password: MOCK_PASSWORD, newPhone: '12345' });
    expect(invalid.ok || invalid.error.code).toBe('INVALID');
    const same = await repo.requestPhoneChange({ password: MOCK_PASSWORD, newPhone: '0917 000 0001' });
    expect(same.ok || same.error.message).toBe('That is already your number.');
    const wrong = await repo.requestPhoneChange({ password: 'nope', newPhone: NEW });
    expect(wrong.ok || wrong.error.message).toBe('That is not your password. Try again.');
    const taken = await repo.requestPhoneChange({ password: MOCK_PASSWORD, newPhone: '0917 000 0002' });
    expect(taken.ok || taken.error.message).toBe('That number already has a Medify account.');
    // Nothing was requested, so no code can confirm anything.
    const early = await repo.confirmPhoneChange({ newPhone: NEW, code: '123456' });
    expect(early.ok || early.error.code).toBe('CODE_INVALID');
    expect(store.get().phone).toBe('+639170000001');
  });

  it('changes the number only with the right code for the requested number', async () => {
    const { repo, store } = setup();
    expect(await repo.requestPhoneChange({ password: MOCK_PASSWORD, newPhone: '0917 000 0020' })).toEqual({
      ok: true,
      data: { phone: NEW },
    });
    expect(store.get().phone).toBe('+639170000001');
    const wrong = await repo.confirmPhoneChange({ newPhone: NEW, code: '000000' });
    expect(wrong.ok || wrong.error.code).toBe('CODE_INVALID');
    const other = await repo.confirmPhoneChange({ newPhone: '+639170000021', code: '123456' });
    expect(other.ok || other.error.code).toBe('CODE_INVALID');
    expect(store.get().phone).toBe('+639170000001');
    expect((await repo.resendPhoneChange(NEW)).ok).toBe(true);
    expect(await repo.confirmPhoneChange({ newPhone: NEW, code: '123456' })).toEqual({ ok: true, data: { phone: NEW } });
    expect(store.get().phone).toBe(NEW);
    // The code is spent.
    const again = await repo.confirmPhoneChange({ newPhone: NEW, code: '123456' });
    expect(again.ok || again.error.code).toBe('CODE_INVALID');
  });

  it('a resend with nothing pending, or for another number, is refused', async () => {
    const { repo } = setup();
    const none = await repo.resendPhoneChange(NEW);
    expect(none.ok || none.error.code).toBe('CODE_INVALID');
    const bad = await repo.resendPhoneChange('x');
    expect(bad.ok || bad.error.code).toBe('INVALID');
  });
});

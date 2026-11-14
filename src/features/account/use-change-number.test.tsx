import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { AccessibilityInfo } from 'react-native';

import { accountError } from '@/data/account/account-errors';

import { fakeAccountRepo, ROSA, TestAuth } from './test-auth';
import { NEW_CODE_SENT, useChangeNumber } from './use-change-number';

const wrapper = ({ children }: { children: ReactNode }) => (
  <TestAuth profile={ROSA} endSession={jest.fn()}>
    {children}
  </TestAuth>
);

async function atCodeStep(repo = fakeAccountRepo()) {
  const onChanged = jest.fn();
  const hook = await renderHook(() => useChangeNumber(repo, onChanged), { wrapper });
  await act(async () => {
    hook.result.current.setPassword('medify-demo');
    hook.result.current.setNewPhone('09170000023');
  });
  await act(async () => hook.result.current.sendCode());
  return { ...hook, repo, onChanged };
}

describe('useChangeNumber (it-9 D9)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('sending the code clears the password and moves to the code step', async () => {
    const { result, repo } = await atCodeStep();
    expect(repo.requestPhoneChange).toHaveBeenCalledTimes(1);
    expect(result.current.step).toBe('code');
    expect(result.current.sentTo).toBe('+639170000023');
    expect(result.current.password).toBe('');
  });

  it('resend says a new code went out, or shows why not', async () => {
    const resendPhoneChange = jest.fn()
      .mockResolvedValueOnce({ ok: true, data: null })
      .mockResolvedValueOnce({ ok: false, error: accountError('RATE_LIMITED', 'phone') });
    const { result } = await atCodeStep(fakeAccountRepo({ resendPhoneChange }));
    let isSent = false;
    await act(async () => { isSent = await result.current.resend(); });
    expect(isSent).toBe(true);
    expect(result.current.notice).toBe(NEW_CODE_SENT);
    expect(resendPhoneChange).toHaveBeenCalledWith('+639170000023');
    await act(async () => { isSent = await result.current.resend(); });
    expect(isSent).toBe(false);
    expect(result.current.notice).toBeNull();
    expect(result.current.formError).toBeTruthy();
  });

  it('a malformed code makes no call; another failure is a form error', async () => {
    const confirmPhoneChange = jest.fn(async () => ({ ok: false as const, error: accountError('NETWORK', 'phone') }));
    const { result } = await atCodeStep(fakeAccountRepo({ confirmPhoneChange }));
    await act(async () => result.current.setCode('12'));
    await act(async () => result.current.confirm());
    expect(result.current.errors.code).toBe('Enter the 6-digit code from the SMS.');
    expect(confirmPhoneChange).not.toHaveBeenCalled();
    await act(async () => result.current.setCode('123456'));
    await act(async () => result.current.confirm());
    expect(result.current.formError).toMatch(/cannot tell whether your number was changed/);
  });
});

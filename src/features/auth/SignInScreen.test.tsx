import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { router, useLocalSearchParams } from 'expo-router';

import type { Result } from '@/data/types';
import type { AuthErrorCode, AuthSession } from '@/data/auth/auth-repository';

import { SignInScreen } from './SignInScreen';
import { AuthContext, type AuthContextValue } from './use-auth';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn() },
  useLocalSearchParams: jest.fn(() => ({})),
  Link: ({ children }: { children: unknown }) => children,
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

type SignIn = AuthContextValue['signIn'];

async function renderWith(signIn: SignIn, extra: Partial<AuthContextValue> = {}) {
  const value = {
    status: 'signedOut',
    profile: null,
    needsWelcome: false,
    pendingPhone: null,
    pendingName: null,
    isStatusPromptDismissed: false,
    signIn,
    setPendingPhone: jest.fn(),
    resendCode: jest.fn(),
    signedOutNotice: null,
    clearSignedOutNotice: jest.fn(),
    ...extra,
  } as unknown as AuthContextValue;
  await render(
    <AuthContext.Provider value={value}>
      <SignInScreen />
    </AuthContext.Provider>,
  );
}

const fail = (code: AuthErrorCode): Result<AuthSession, AuthErrorCode> => ({ ok: false, error: { code, message: code } });

describe('SignInScreen (plan D13)', () => {
  beforeEach(() => {
    jest.mocked(useLocalSearchParams).mockReturnValue({});
  });

  it('an empty submit shows field errors and makes no call', async () => {
    const signIn = jest.fn();
    await renderWith(signIn);
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(screen.getByText('Enter your mobile number.')).toBeTruthy();
    expect(screen.getByText('Enter your password.')).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });

  it('shows the credentials box for INVALID_CREDENTIALS', async () => {
    const signIn = jest.fn(async () => fail('INVALID_CREDENTIALS'));
    await renderWith(signIn);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '0917 000 0001');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'wrong-password');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(signIn).toHaveBeenCalledWith(expect.objectContaining({ phone: '+639170000001', password: 'wrong-password' }));
    expect(screen.getByText('Those details do not match an account.')).toBeTruthy();
    expect(screen.getByText('Check the number and try the password again.')).toBeTruthy();
  });

  it('a double tap makes one call', async () => {
    const answer: Result<AuthSession, AuthErrorCode> = { ok: true, data: { userId: 'u' } };
    // A second submit arrives while the first sign-in is still on its way, before the busy
    // button has re-rendered. Only the screen's own guard can stop it. It is sent with the
    // keyboard's "Go", the other way to submit, because both run the same submit.
    const submitAgain = () => screen.getByLabelText('Password').props.onSubmitEditing();
    const signIn = jest.fn(async () => {
      submitAgain();
      return answer;
    });
    await renderWith(signIn);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '09170000001');
    await fireEvent.changeText(screen.getByLabelText('Password'), 'medify-demo');
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(signIn).toHaveBeenCalledTimes(1);
    // The sign-in has answered and the screen has settled: nothing is left running.
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).not.toBeBusy());
  });

  it.each([
    [{ kind: 'deactivated' as const }, 'Your account is deactivated.', "Reminders and your companion's alerts are off. Sign in at any time to reactivate it."],
    [
      { kind: 'deletionRequested' as const, dueAt: new Date(2026, 11, 15) },
      'Your account will be deleted on 15 Dec 2026.',
      'Sign in before then to cancel the deletion.',
    ],
  ])('shows the it-7 notice %#, and clears it on the next attempt', async (notice, title, body) => {
    const clearSignedOutNotice = jest.fn();
    await renderWith(jest.fn(async () => fail('INVALID_CREDENTIALS')), { signedOutNotice: notice, clearSignedOutNotice });
    expect(await screen.findByText(title)).toBeTruthy();
    expect(screen.getByText(body)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    expect(clearSignedOutNotice).toHaveBeenCalledTimes(1);
  });

  it('"Forgot password?" opens the reset screen (it-16 D8)', async () => {
    await renderWith(jest.fn());
    await fireEvent.press(screen.getByRole('button', { name: 'Forgot password?' }));
    expect(router.push).toHaveBeenCalledWith('/forgot-password');
    expect(screen.queryByText(/next version/)).toBeNull();
  });

  it('shows "Your password was changed" after a reset whose sign-in failed', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ reset: 'done' });
    await renderWith(jest.fn());
    expect(screen.getByText('Your password was changed. Sign in with your new password.')).toBeTruthy();
  });

  it('shows no reset banner for any other value', async () => {
    jest.mocked(useLocalSearchParams).mockReturnValue({ reset: 'x' });
    await renderWith(jest.fn());
    expect(screen.queryByText(/Your password was changed/)).toBeNull();
  });

});

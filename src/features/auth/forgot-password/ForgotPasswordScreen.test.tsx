import { fireEvent, render, screen } from '@testing-library/react-native';
import type { ReactElement } from 'react';
import { router } from 'expo-router';
import { AccessibilityInfo } from 'react-native';

import type { AuthErrorCode, AuthSession } from '@/data/auth/auth-repository';
import { MOCK_RESET_CODE, MockPasswordResetRepository } from '@/data/auth/mock-password-reset-repository';
import { resetError, resetMessage } from '@/data/auth/password-reset-errors';
import type { Result } from '@/data/types';

import { AuthContext, type AuthContextValue } from '../use-auth';
import { ForgotPasswordScreen } from './ForgotPasswordScreen';

jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: jest.fn(() => false) },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default,
);

type SignIn = AuthContextValue['signIn'];
const signedIn: Result<AuthSession, AuthErrorCode> = { ok: true, data: { userId: 'u' } };
const NEW_PASSWORD = 'a-new-password';

function setup(signIn: SignIn = jest.fn(async () => signedIn)) {
  const repository = new MockPasswordResetRepository();
  jest.spyOn(repository, 'requestCode');
  jest.spyOn(repository, 'verifyCode');
  jest.spyOn(repository, 'setPassword');
  jest.spyOn(repository, 'cancel');
  const value = { status: 'signedOut', profile: null, signIn } as unknown as AuthContextValue;
  const ui = (
    <AuthContext.Provider value={value}>
      <ForgotPasswordScreen repository={repository} />
    </AuthContext.Provider>
  );
  return { repository, signIn, ui };
}

async function toCodeStep(ui: ReactElement, phone = '0917 000 0013') {
  const view = await render(ui);
  await fireEvent.changeText(screen.getByLabelText('Mobile number'), phone);
  await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
  await screen.findByText('Enter the code');
  return view;
}

async function toPasswordStep(ui: ReactElement) {
  const view = await toCodeStep(ui);
  await fireEvent.changeText(screen.getByLabelText('6-digit code'), MOCK_RESET_CODE);
  await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
  await screen.findByText('Choose a new password');
  return view;
}

describe('ForgotPasswordScreen (it-16 D8)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('step 1 asks for the number and validates it before any call', async () => {
    const { repository, ui } = setup();
    await render(ui);
    expect(screen.getByText('Reset your password')).toBeTruthy();
    expect(screen.getByText("Enter the mobile number of your Medify account. We'll text it a 6-digit code.")).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByText('Enter your mobile number.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(/^Mobile number/), '12345');
    await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
    expect(screen.getByText('Enter a Philippine mobile number, like 0917 555 0134.')).toBeTruthy();
    expect(repository.requestCode).not.toHaveBeenCalled();
  });

  it('"Back to Log in" goes to Log in', async () => {
    const { ui } = setup();
    await render(ui);
    await fireEvent.press(screen.getByRole('button', { name: 'Back to Log in' }));
    expect(router.replace).toHaveBeenCalledWith('/sign-in');
  });

  it('step 2 uses the same neutral wording for every number (C106)', async () => {
    const { repository, ui } = setup();
    await toCodeStep(ui, '0917 555 4567');
    expect(repository.requestCode).toHaveBeenCalledWith('+639175554567');
    expect(screen.getByText("If 0917 *** 4567 has a Medify account, we've texted it a 6-digit code.")).toBeTruthy();
    expect(screen.queryByText(/0917 555 4567/)).toBeNull();
    expect(screen.getByText(/Send a new code in/)).toBeTruthy();
  });

  it('shows a request error on step 1 and stays there', async () => {
    const { repository, ui } = setup();
    jest.mocked(repository.requestCode).mockResolvedValueOnce(resetError('RATE_LIMITED', 'request'));
    await render(ui);
    await fireEvent.changeText(screen.getByLabelText('Mobile number'), '0917 000 0013');
    await fireEvent.press(screen.getByRole('button', { name: 'Send code' }));
    expect(await screen.findByText(resetMessage('RATE_LIMITED', 'request'))).toBeTruthy();
    expect(screen.getByText('Reset your password')).toBeTruthy();
  });

  it('a wrong code shows the reset message and stays on step 2', async () => {
    const { ui } = setup();
    await toCodeStep(ui);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '000000');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(
      await screen.findByText('That code is not right, or it has expired. Check the text message, or send a new code.'),
    ).toBeTruthy();
    expect(screen.getByText('Enter the code')).toBeTruthy();
  });

  it('an incomplete code is refused before any call', async () => {
    const { repository, ui } = setup();
    await toCodeStep(ui);
    await fireEvent.changeText(screen.getByLabelText('6-digit code'), '12');
    await fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(screen.getByText('Enter the 6-digit code from the SMS.')).toBeTruthy();
    expect(repository.verifyCode).not.toHaveBeenCalled();
  });

  it('"Use a different number" cancels the code and goes back to step 1', async () => {
    const { repository, ui } = setup();
    await toCodeStep(ui);
    await fireEvent.press(screen.getByRole('button', { name: 'Use a different number' }));
    expect(repository.cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Reset your password')).toBeTruthy();
  });

  it('leaving on step 2 or 3 cancels the code session', async () => {
    const first = setup();
    const view = await toCodeStep(first.ui);
    await view.unmount();
    expect(first.repository.cancel).toHaveBeenCalled();

    const second = setup();
    const again = await toPasswordStep(second.ui);
    jest.mocked(second.repository.cancel).mockClear();
    await again.unmount();
    expect(second.repository.cancel).toHaveBeenCalled();
  });

  it('step 3 checks the sign-up password rule before any call', async () => {
    const { repository, ui } = setup();
    await toPasswordStep(ui);
    expect(screen.getByText('This signs you out of Medify on every other phone and browser.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('New password'), 'short');
    await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(screen.getByText('Use at least 8 characters for your password.')).toBeTruthy();
    expect(repository.setPassword).not.toHaveBeenCalled();
  });

  it('saves, then signs in with the new password', async () => {
    const { repository, signIn, ui } = setup();
    await toPasswordStep(ui);
    await fireEvent.changeText(screen.getByLabelText('New password'), NEW_PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(repository.setPassword).toHaveBeenCalledWith(NEW_PASSWORD);
    expect(signIn).toHaveBeenCalledWith({ phone: '+639170000013', password: NEW_PASSWORD, remember: true });
    expect(router.replace).not.toHaveBeenCalled();
  });

  it('goes to Log in with the "password was changed" banner when that sign-in fails', async () => {
    const signIn = jest.fn(async () => ({ ok: false, error: { code: 'NETWORK', message: 'x' } }) as Result<AuthSession, AuthErrorCode>);
    const { ui } = setup(signIn);
    await toPasswordStep(ui);
    await fireEvent.changeText(screen.getByLabelText('New password'), NEW_PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(router.replace).toHaveBeenCalledWith({ pathname: '/sign-in', params: { reset: 'done' } });
  });

  it('a save error is shown as given and keeps step 3', async () => {
    const { repository, ui } = setup();
    jest.mocked(repository.setPassword).mockResolvedValueOnce(resetError('SAME_PASSWORD', 'password'));
    await toPasswordStep(ui);
    await fireEvent.changeText(screen.getByLabelText('New password'), NEW_PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(await screen.findByText('Choose a new password that is different from your old one.')).toBeTruthy();
    expect(screen.getByText('Choose a new password')).toBeTruthy();
  });

  it('an expired code session sends the person back to step 1 with the message', async () => {
    const { repository, signIn, ui } = setup();
    jest.mocked(repository.setPassword).mockResolvedValueOnce(resetError('NO_CODE_SESSION', 'password'));
    await toPasswordStep(ui);
    await fireEvent.changeText(screen.getByLabelText('New password'), NEW_PASSWORD);
    await fireEvent.press(screen.getByRole('button', { name: 'Save and sign in' }));
    expect(await screen.findByText("Your code has expired. Start again and we'll text you a new code.")).toBeTruthy();
    expect(screen.getByText('Reset your password')).toBeTruthy();
    expect(signIn).not.toHaveBeenCalled();
  });
});

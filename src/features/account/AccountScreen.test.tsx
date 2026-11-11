import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import type { AccountProfile } from '@/data/auth/auth-repository';

import { AccountScreen } from './AccountScreen';
import { fakeAccountRepo, HeaderName, ROSA, TestAuth } from './test-auth';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true } }));

async function renderScreen(profile: AccountProfile = ROSA, repo = fakeAccountRepo()) {
  const endSession = jest.fn(async () => {});
  await render(
    <TestAuth profile={profile} endSession={endSession}>
      <HeaderName />
      <AccountScreen repository={repo} />
    </TestAuth>,
  );
  return { repo, endSession };
}

describe('AccountScreen (164 / 165 / 183)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('saves the details, says so, and updates the header name', async () => {
    const { repo } = await renderScreen();
    expect(screen.getByTestId('header-name')).toHaveTextContent('Rosa');
    await fireEvent.changeText(screen.getByLabelText('Your name'), '  Rosa Cruz ');
    await fireEvent.changeText(screen.getByLabelText('Email address (optional)'), 'Rosa@Example.com');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(repo.updateDetails).toHaveBeenCalledWith({ displayName: 'Rosa Cruz', email: 'rosa@example.com' });
    expect(await screen.findByText('Your details are saved.')).toBeTruthy();
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith('Your details are saved.');
    expect(screen.getByTestId('header-name')).toHaveTextContent('Rosa Cruz');
  });

  it('shows the validation messages and makes no call', async () => {
    const { repo } = await renderScreen();
    await fireEvent.changeText(screen.getByLabelText('Your name'), ' ');
    await fireEvent.changeText(screen.getByLabelText('Email address (optional)'), 'x@y');
    await fireEvent.press(screen.getByRole('button', { name: 'Save' }));
    expect(screen.getByText('Enter your name. This is the name a companion sees in an alert.')).toBeTruthy();
    expect(screen.getByText('Enter an email address like name@example.com, or leave it empty.')).toBeTruthy();
    expect(repo.updateDetails).not.toHaveBeenCalled();
  });

  it('the number is read only, with the C45 hint', async () => {
    await renderScreen();
    const field = screen.getByLabelText('Mobile number, 0917 555 0134');
    expect(field.props.editable).toBe(false);
    expect(screen.getByText('You sign in with this number.')).toBeTruthy();
  });

  it('a deactivated account shows "Reactivate account" instead of Deactivate', async () => {
    await renderScreen({ ...ROSA, state: 'deactivated' });
    expect(screen.getByRole('button', { name: 'Reactivate account' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Deactivate' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Request deletion' })).toBeTruthy();
  });

  it('a deletion request shows the date and Cancel deletion, and no "Request deletion"', async () => {
    await renderScreen({ ...ROSA, state: 'deletionRequested', deletionDueAt: new Date(2026, 11, 15) });
    expect(screen.getByText('Your account is set to be deleted on 15 Dec 2026.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel deletion' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Request deletion' })).toBeNull();
  });

  it('deactivate: the dialog text, one call for a double tap, then the session ends', async () => {
    // The request takes a moment, so both taps land before it answers.
    const repo = fakeAccountRepo({
      deactivate: jest.fn(() => new Promise((r) => setTimeout(() => r({ ok: true as const, data: null }), 50))),
    });
    const { endSession } = await renderScreen(ROSA, repo);
    await fireEvent.press(screen.getByRole('button', { name: 'Deactivate' }));
    expect(screen.getByText('Deactivate your account?')).toBeTruthy();
    expect(screen.getByText(/Sign in again and confirm at any time to reactivate\.$/)).toBeTruthy();
    expect(screen.queryByText(/one year/)).toBeNull();
    const confirm = screen.getAllByRole('button', { name: 'Deactivate' }).at(-1)!;
    await Promise.all([fireEvent.press(confirm), fireEvent.press(confirm)]);
    await waitFor(() => expect(endSession).toHaveBeenCalledWith({ kind: 'deactivated' }));
    expect(repo.deactivate).toHaveBeenCalledTimes(1);
  });
});

import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { accountError } from '@/data/account/account-errors';

import { AccountScreen } from './AccountScreen';
import { fakeAccountRepo, ROSA, TestAuth } from './test-auth';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

async function open(repo = fakeAccountRepo()) {
  await render(
    <TestAuth profile={ROSA} endSession={jest.fn()}>
      <AccountScreen repository={repo} />
    </TestAuth>,
  );
  await fireEvent.press(screen.getByRole('button', { name: 'Change password' }));
  return repo;
}

const submit = () => fireEvent.press(screen.getAllByRole('button', { name: 'Change password' }).at(-1)!);

describe('ChangePasswordDialog (C46)', () => {
  it('shows the field messages and makes no call', async () => {
    const repo = await open();
    await fireEvent.changeText(screen.getByLabelText(/^New password/), 'short');
    await submit();
    expect(screen.getByText('Enter your current password.')).toBeTruthy();
    expect(screen.getByText('Use at least 8 characters for your password.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(/^Current password/), 'same-password');
    await fireEvent.changeText(screen.getByLabelText(/^New password/), 'same-password');
    await submit();
    expect(screen.getByText('Choose a new password that is different from your current one.')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText(/^New password/), 'a'.repeat(73));
    await submit();
    expect(screen.getByText('Keep your password under 72 characters.')).toBeTruthy();
    expect(repo.changePassword).not.toHaveBeenCalled();
  });

  it('a wrong current password says so', async () => {
    const repo = await open(
      fakeAccountRepo({ changePassword: jest.fn(async () => ({ ok: false as const, error: accountError('WRONG_PASSWORD', 'password') })) }),
    );
    await fireEvent.changeText(screen.getByLabelText(/^Current password/), 'nope-nope');
    await fireEvent.changeText(screen.getByLabelText(/^New password/), 'new-password-1');
    await submit();
    expect(await screen.findByText('That is not your current password. Try again.')).toBeTruthy();
    expect(repo.changePassword).toHaveBeenCalledWith({ currentPassword: 'nope-nope', newPassword: 'new-password-1' });
  });

  it('success closes the dialog and shows "Your password is changed."', async () => {
    await open();
    await fireEvent.changeText(screen.getByLabelText(/^Current password/), 'medify-demo');
    await fireEvent.changeText(screen.getByLabelText(/^New password/), 'medify-demo2');
    await submit();
    expect(await screen.findByText('Your password is changed.')).toBeTruthy();
    await waitFor(() => expect(screen.queryByLabelText(/^Current password/)).toBeNull());
  });
});

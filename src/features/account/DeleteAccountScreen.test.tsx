import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { accountError } from '@/data/account/account-errors';

import { DeleteAccountScreen } from './DeleteAccountScreen';
import { fakeAccountRepo, ROSA, TestAuth } from './test-auth';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => true } }));

async function renderScreen(repo = fakeAccountRepo()) {
  const endSession = jest.fn(async () => {});
  await render(
    <TestAuth profile={ROSA} endSession={endSession}>
      <DeleteAccountScreen repository={repo} />
    </TestAuth>,
  );
  return { repo, endSession };
}

const field = () => screen.getByLabelText(/^Enter your password to continue/);
const request = () => fireEvent.press(screen.getByRole('button', { name: 'Request deletion' }));

describe('DeleteAccountScreen (166 / 183)', () => {
  it('shows the warning, and an empty password makes no call', async () => {
    const { repo } = await renderScreen();
    expect(screen.getByText("After that, it can't be undone.")).toBeTruthy();
    await request();
    expect(screen.getByText('Enter your password to continue.')).toBeTruthy();
    expect(repo.requestDeletion).not.toHaveBeenCalled();
  });

  it('a wrong password says so and clears the field', async () => {
    const repo = fakeAccountRepo({
      requestDeletion: jest.fn(async () => ({ ok: false as const, error: accountError('WRONG_PASSWORD', 'delete') })),
    });
    await renderScreen(repo);
    await fireEvent.changeText(field(), 'not-it');
    await request();
    expect(await screen.findByText('That password is not right. Try again.')).toBeTruthy();
    expect(field().props.value).toBe('');
  });

  it('a network failure never claims success', async () => {
    const repo = fakeAccountRepo({
      requestDeletion: jest.fn(async () => ({ ok: false as const, error: accountError('NETWORK', 'delete') })),
    });
    const { endSession } = await renderScreen(repo);
    await fireEvent.changeText(field(), 'medify-demo');
    await request();
    expect(await screen.findByText(/cannot tell whether your request was received/)).toBeTruthy();
    expect(endSession).not.toHaveBeenCalled();
  });

  it('success ends the session with the due date', async () => {
    const { repo, endSession } = await renderScreen();
    await fireEvent.changeText(field(), 'medify-demo');
    await request();
    await waitFor(() =>
      expect(endSession).toHaveBeenCalledWith({ kind: 'deletionRequested', dueAt: new Date(2026, 11, 15) }),
    );
    expect(repo.requestDeletion).toHaveBeenCalledWith('medify-demo');
  });
});

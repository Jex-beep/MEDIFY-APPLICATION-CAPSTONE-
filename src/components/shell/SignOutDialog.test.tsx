import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { OFFLINE_COPY, signOutWarningBody } from '@/domain/offline-copy';
import { fakeOfflineStatus, queued } from '@/features/offline/offline-status-fixtures';
import type { OfflineStatus } from '@/features/offline/use-offline-status';

import { SignOutDialog } from './SignOutDialog';

jest.mock('@/data', () => ({ dataSource: 'supabase' }));

const mockAuth = { signOut: jest.fn(async () => undefined), prepareSignOut: jest.fn(async () => 0) };
jest.mock('@/features/auth/use-auth', () => ({ useAuth: () => mockAuth }));

let mockOffline: OfflineStatus;
jest.mock('@/features/offline/use-offline-status', () => ({ useOfflineStatus: () => mockOffline }));

async function renderDialog() {
  const onClose = jest.fn();
  await render(<SignOutDialog isVisible onClose={onClose} />);
  return onClose;
}

describe('SignOutDialog with confirmations waiting (it-11 Step 11)', () => {
  beforeEach(() => {
    mockAuth.signOut.mockClear();
    mockAuth.prepareSignOut.mockReset();
    mockOffline = fakeOfflineStatus();
  });

  it('nothing waiting: tries to send, then signs out as before', async () => {
    mockAuth.prepareSignOut.mockResolvedValue(0);
    const onClose = await renderDialog();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign out' })));
    expect(mockAuth.prepareSignOut).toHaveBeenCalledTimes(1);
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByText(OFFLINE_COPY.signOutWarningTitle)).toBeNull();
  });

  it('some still waiting: warns; "Stay signed in" keeps the session', async () => {
    mockAuth.prepareSignOut.mockResolvedValue(2);
    const onClose = await renderDialog();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign out' })));
    expect(screen.getByText(OFFLINE_COPY.signOutWarningTitle)).toBeTruthy();
    expect(screen.getByText(signOutWarningBody(2))).toBeTruthy();
    expect(mockAuth.signOut).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByRole('button', { name: OFFLINE_COPY.stayButton }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockAuth.signOut).not.toHaveBeenCalled();
  });

  it('some still waiting: "Sign out anyway" signs out', async () => {
    mockAuth.prepareSignOut.mockResolvedValue(1);
    const onClose = await renderDialog();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign out' })));
    await act(async () => fireEvent.press(screen.getByRole('button', { name: OFFLINE_COPY.signOutAnyway })));
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();
  });

  it('a failed check with something waiting on the phone still warns', async () => {
    mockOffline = fakeOfflineStatus({ waiting: [queued()] });
    mockAuth.prepareSignOut.mockRejectedValue(new Error('no connection'));
    await renderDialog();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign out' })));
    expect(screen.getByText(OFFLINE_COPY.signOutWarningTitle)).toBeTruthy();
    expect(screen.getByText(signOutWarningBody(1))).toBeTruthy();
    expect(mockAuth.signOut).not.toHaveBeenCalled();
  });

  it('a failed check with nothing waiting signs out', async () => {
    mockAuth.prepareSignOut.mockRejectedValue(new Error('no connection'));
    await renderDialog();
    await act(async () => fireEvent.press(screen.getByRole('button', { name: 'Sign out' })));
    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(OFFLINE_COPY.signOutWarningTitle)).toBeNull();
  });
});

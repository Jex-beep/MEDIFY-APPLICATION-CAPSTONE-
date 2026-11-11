import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';

import { MockAdminRepository } from '@/data/admin/mock-admin-repository';

import { AccountsScreen } from './AccountsScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const today = new Date(2026, 9, 11, 10, 0);
const clock = { now: () => today };

async function renderScreen(repo = new MockAdminRepository(clock, today)) {
  const list = jest.spyOn(repo, 'listAccounts');
  const set = jest.spyOn(repo, 'setAccountState');
  await render(<AccountsScreen repository={repo} clock={clock} />);
  await screen.findByText('Showing 8 of 8 accounts');
  return { repo, list, set };
}

describe('AccountsScreen (166)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it('says what administrators cannot see, and shows masked numbers and status chips', async () => {
    await renderScreen();
    expect(
      screen.getByText(
        'You manage accounts only. Medicines, schedules, doses, supply and adherence records are not visible to administrators.',
      ),
    ).toBeTruthy();
    expect(screen.getByText(/0917 \*\*\* 0134/)).toBeTruthy();
    expect(screen.getAllByText('Active').length).toBeGreaterThan(0);
    expect(screen.getByText('Deactivated by the user')).toBeTruthy();
    expect(screen.getByText('Deactivated by an administrator')).toBeTruthy();
    expect(screen.getByText('Deletion requested')).toBeTruthy();
    expect(screen.getByText('Deleted on 15 Oct 2026')).toBeTruthy();
  });

  it('a deletion request has no action', async () => {
    await renderScreen();
    expect(screen.getByLabelText('Lito Garcia: No action available')).toBeTruthy();
    expect(screen.queryByRole('button', { name: "Deactivate Lito Garcia's account" })).toBeNull();
    expect(screen.getByRole('button', { name: "Reactivate Miguel Reyes's account" })).toBeTruthy();
  });

  it('debounces the search into one call', async () => {
    const { list } = await renderScreen();
    const field = screen.getByLabelText('Search by name');
    await fireEvent.changeText(field, 'r');
    await fireEvent.changeText(field, 'ro');
    await fireEvent.changeText(field, 'ros');
    await waitFor(() => expect(list.mock.calls.some((c) => c[0].search === 'ros')).toBe(true), { timeout: 2000 });
    expect(list.mock.calls.filter((c) => c[0].search !== '').map((c) => c[0].search)).toEqual(['ros']);
    expect(await screen.findByText('Showing 1 of 1 accounts')).toBeTruthy();
  });

  it('filters by status through the picker', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Status filter: All statuses' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Deletion requested' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Showing 1 of 1 accounts')).toBeTruthy();
    expect(screen.getByText('Lito Garcia')).toBeTruthy();
  });

  it('deactivates after confirming, with one call, and refreshes the list', async () => {
    const { set } = await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: "Deactivate Rosa Dela Cruz's account" }));
    expect(screen.getByText("Deactivate Rosa Dela Cruz's account?")).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Deactivate' }));
    await waitFor(() => expect(set).toHaveBeenCalledTimes(1));
    expect(set).toHaveBeenCalledWith('acct-rosa', 'deactivate');
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith("Rosa Dela Cruz's account is deactivated.");
    expect(await screen.findByRole('button', { name: "Reactivate Rosa Dela Cruz's account" })).toBeTruthy();
  });

  it('says when the status changed meanwhile', async () => {
    const repo = new MockAdminRepository(clock, today);
    jest
      .spyOn(repo, 'setAccountState')
      .mockResolvedValue({ ok: false, error: { code: 'STATE_CHANGED', message: 'x' } });
    await renderScreen(repo);
    await fireEvent.press(screen.getByRole('button', { name: "Deactivate Ana Lim's account" }));
    await fireEvent.press(screen.getByRole('button', { name: 'Deactivate' }));
    expect(await screen.findByText("This account's status changed. The list has been refreshed.")).toBeTruthy();
  });
});

import { fireEvent, render, screen } from '@testing-library/react-native';

import { MockAdminRepository } from '@/data/admin/mock-admin-repository';
import { NBSP } from '@/lib/format';

import { AuditLogScreen } from './AuditLogScreen';

jest.mock('expo-router', () => ({ router: { push: jest.fn(), replace: jest.fn() } }));

const today = new Date(2026, 9, 11, 10, 0);
const clock = { now: () => today };

async function renderScreen(repo = new MockAdminRepository(clock, today)) {
  await render(<AuditLogScreen repository={repo} clock={clock} />);
  await screen.findByText(`11 Oct 2026, 9:42${NBSP}am`);
  return repo;
}

describe('AuditLogScreen (167)', () => {
  it('lists this month, newest first, with "Deleted account" for an erased one', async () => {
    await renderScreen();
    expect(screen.getByText('Every administrator action is recorded here with the action, the account affected, the time and the administrator who performed it.')).toBeTruthy();
    expect(screen.getByText('Deactivated account: Miguel Reyes')).toBeTruthy();
    expect(screen.getAllByText(/Deleted account/).length).toBe(2);
    expect(screen.getByRole('button', { name: 'Period: 1 – 11 Oct 2026' })).toBeTruthy();
  });

  it('filters by action and administrator', async () => {
    await renderScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Action filter: All actions' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Reactivated account' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByRole('button', { name: 'Action filter: Reactivated account' })).toBeTruthy();
    expect(screen.queryByText('Deactivated account: Miguel Reyes')).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Administrator filter: All administrators' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Mara Torres' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('Reactivated account: Deleted account')).toBeTruthy();
    expect(screen.queryByText('Reactivated account: Ana Lim')).toBeNull();
  });

  it('says when there is nothing in the period', async () => {
    const repo = new MockAdminRepository(clock, new Date(2025, 0, 1));
    await render(<AuditLogScreen repository={repo} clock={clock} />);
    expect(await screen.findByText('No administrator actions in this period.')).toBeTruthy();
  });
});

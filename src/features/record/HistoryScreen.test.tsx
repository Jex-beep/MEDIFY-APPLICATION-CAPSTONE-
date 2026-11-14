import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import type { HistoryQuery } from '@/data/record-types';
import { historyRow } from '@/domain/test-helpers';

import { HistoryScreen } from './HistoryScreen';
import { fakeRecordRepo } from './test-repo';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());

const rows = Array.from({ length: 25 }, (_, i) =>
  historyRow({ day: '2026-09-19', localTime: '20:00', outcome: i === 0 ? 'notConfirmed' : 'onTime', withdrawnTime: i === 0 ? '20:06' : null }),
);
const queries = (repo: ReturnType<typeof fakeRecordRepo>) => repo.history.mock.calls.map((c) => c[1] as HistoryQuery);

describe('HistoryScreen (158)', () => {
  it('shows rows, the withdrawal line and the count; Show more asks for offset 25', async () => {
    const repo = fakeRecordRepo({ history: jest.fn(async () => ({ total: 52, rows })) });
    await render(<HistoryScreen repository={repo} />);
    expect(await screen.findByText('Showing 25 of 52 doses')).toBeTruthy();
    expect(screen.getByText(/Confirmation withdrawn at 8:06/)).toBeTruthy();
    expect(queries(repo)[0]).toMatchObject({ from: '2026-09-01', to: '2026-09-30', sort: 'dateDesc', offset: 0, limit: 25 });
    await fireEvent.press(screen.getByRole('button', { name: 'Show more' }));
    await waitFor(() => expect(queries(repo).some((q) => q.offset === 25 && q.limit === 25)).toBe(true));
    expect(await screen.findByText('Showing 50 of 52 doses')).toBeTruthy();
  });

  it('debounces the search into one call', async () => {
    const repo = fakeRecordRepo({ history: jest.fn(async () => ({ total: 1, rows: rows.slice(1, 2) })) });
    await render(<HistoryScreen repository={repo} />);
    const field = await screen.findByLabelText('Search by medicine');
    await fireEvent.changeText(field, 'm');
    await fireEvent.changeText(field, 'me');
    await fireEvent.changeText(field, 'met');
    await waitFor(() => expect(queries(repo).some((q) => q.search === 'met')).toBe(true), { timeout: 2000 });
    expect(queries(repo).filter((q) => q.search !== undefined)).toEqual([expect.objectContaining({ search: 'met' })]);
  });

  it('filters by status through the picker', async () => {
    const repo = fakeRecordRepo({ history: jest.fn(async () => ({ total: 1, rows: rows.slice(0, 1) })) });
    await render(<HistoryScreen repository={repo} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Status filter: All statuses' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Not confirmed' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(queries(repo).some((q) => q.outcome === 'notConfirmed')).toBe(true));
    expect(await screen.findByRole('button', { name: 'Status filter: Not confirmed' })).toBeTruthy();
  });

  it('lists an as-needed intake, and the "As needed" status asks for it (it-9 D6)', async () => {
    const intake = historyRow({ day: '2026-09-19', outcome: 'asNeeded', medicationName: 'Paracetamol', localTime: '14:05', confirmedDay: '2026-09-19', confirmedTime: '14:05' });
    const repo = fakeRecordRepo({ history: jest.fn(async () => ({ total: 1, rows: [intake] })) });
    await render(<HistoryScreen repository={repo} />);
    expect(await screen.findByText(/Taken at 2:05\spm, 19 Sep/)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Status filter: All statuses' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'As needed' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    await waitFor(() => expect(queries(repo).some((q) => q.outcome === 'asNeeded')).toBe(true));
    expect(await screen.findByRole('button', { name: 'Status filter: As needed' })).toBeTruthy();
  });

  it('says when nothing matches, and Clear filters goes back to all', async () => {
    const repo = fakeRecordRepo({ history: jest.fn(async () => ({ total: 0, rows: [] })) });
    await render(<HistoryScreen repository={repo} />);
    await fireEvent.press(await screen.findByRole('button', { name: 'Status filter: All statuses' }));
    await fireEvent.press(screen.getByRole('radio', { name: 'Skipped on purpose' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Apply' }));
    expect(await screen.findByText('No doses match. Try another medicine, status or date range.')).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: 'Clear filters' }));
    expect(await screen.findByRole('button', { name: 'Status filter: All statuses' })).toBeTruthy();
    expect(queries(repo)[queries(repo).length - 1].outcome).toBeUndefined();
  });
});

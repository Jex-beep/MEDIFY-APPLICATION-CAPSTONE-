import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';

import { historyRow } from '@/domain/test-helpers';

import { MissedDosesScreen, openingWeek } from './MissedDosesScreen';
import { fakeRecordRepo } from './test-repo';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());

describe('MissedDosesScreen (159)', () => {
  it("lists last full week's doses not confirmed, says how many more, and keeps the companion note", async () => {
    const rows = Array.from({ length: 100 }, () => historyRow({ day: '2026-09-17', localTime: '20:00', outcome: 'notConfirmed' }));
    const repo = fakeRecordRepo({ history: jest.fn(async () => ({ total: 103, rows })) });
    await render(<MissedDosesScreen repository={repo} />);
    expect(await screen.findByText('14 – 20 September 2026 · 103 doses not confirmed in time')).toBeTruthy();
    expect(screen.getByText('and 3 more not shown')).toBeTruthy();
    expect(screen.getByText('This report covers Monday to Sunday. Only you get this report. Your companion is not sent it.')).toBeTruthy();
    expect(repo.history).toHaveBeenCalledWith(
      { kind: 'self' },
      { from: '2026-09-14', to: '2026-09-20', outcome: 'notConfirmed', sort: 'dateAsc', offset: 0, limit: 100 },
    );
  });

  it('says when nothing was left unconfirmed', async () => {
    await render(<MissedDosesScreen repository={fakeRecordRepo()} />);
    expect(await screen.findByText('No doses were left unconfirmed that week.')).toBeTruthy();
  });

  it('marks the weekly report read once the last full week is shown (it-14)', async () => {
    const repo = fakeRecordRepo();
    await render(<MissedDosesScreen repository={repo} />);
    await screen.findByText('No doses were left unconfirmed that week.');
    await waitFor(() => expect(repo.markMissedReportRead).toHaveBeenCalledWith('2026-09-14'));
    await fireEvent.press(screen.getByRole('button', { name: 'Earlier week' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Later week' }));
    await screen.findByText(/^14 – 20 September 2026/);
    expect(repo.markMissedReportRead).toHaveBeenCalledTimes(1);
  });

  it('a failed mark-read changes nothing on screen', async () => {
    const repo = fakeRecordRepo({ markMissedReportRead: jest.fn(async () => Promise.reject(new Error('offline'))) });
    await render(<MissedDosesScreen repository={repo} />);
    await waitFor(() => expect(repo.markMissedReportRead).toHaveBeenCalled());
    expect(screen.getByText('No doses were left unconfirmed that week.')).toBeTruthy();
  });

  it('opens the week in ?week= and does not mark an older week read', async () => {
    const repo = fakeRecordRepo();
    await render(<MissedDosesScreen repository={repo} week="2026-09-09" />);
    expect(await screen.findByText(/^7 – 13 September 2026/)).toBeTruthy();
    expect(repo.history).toHaveBeenCalledWith({ kind: 'self' }, expect.objectContaining({ from: '2026-09-07', to: '2026-09-13' }));
    expect(repo.markMissedReportRead).not.toHaveBeenCalled();
  });
});

describe('openingWeek (it-14)', () => {
  const first = { from: '2026-07-27', to: '2026-08-02' };
  const last = { from: '2026-09-14', to: '2026-09-20' };

  it('opens the week of a valid day inside the range', () => {
    expect(openingWeek('2026-09-14', first, last)).toEqual(last);
    expect(openingWeek('2026-08-20', first, last)).toEqual({ from: '2026-08-17', to: '2026-08-23' });
  });

  it('clamps to the first and the last complete week', () => {
    expect(openingWeek('2026-01-05', first, last)).toEqual(first);
    expect(openingWeek('2026-09-23', first, last)).toEqual(last);
  });

  it('opens the last complete week for anything invalid or missing', () => {
    for (const bad of [undefined, '', 'last', '2026-02-30', '2026-9-14']) {
      expect(openingWeek(bad, first, last)).toEqual(last);
    }
  });
});


import { render, screen } from '@testing-library/react-native';

import { historyRow } from '@/domain/test-helpers';

import { MissedDosesScreen } from './MissedDosesScreen';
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
});

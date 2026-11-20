import { render, screen } from '@testing-library/react-native';

import { ReadError } from '@/data/supabase/read-error';
import { SupabaseRecordRepository } from '@/data/supabase/supabase-record-repository';
import { fakeHub, fakeRecordGateway } from '@/data/supabase/test-helpers';
import { accessLostMessage } from '@/data/supabase/record-errors';
import { CONTEXT, historyRow } from '@/domain/test-helpers';

import { PersonRecordScreen } from './PersonRecordScreen';
import { fakeRecordRepo, MISSED_REPORT } from './test-repo';

jest.mock('expo-router', () => jest.requireActual('./test-repo').routerMock());

const PAIRING = '0b6c3c2e-4444-4a8e-9a54-6a1f7a0e0004';
const SCOPE = { kind: 'companion', pairingId: PAIRING };

describe('PersonRecordScreen (FR-25, view only)', () => {
  it("shows Rosa's summary and history, and nothing that exports or changes anything", async () => {
    const repo = fakeRecordRepo({
      history: jest.fn(async () => ({ total: 1, rows: [historyRow({ day: '2026-09-19', outcome: 'onTime' })] })),
      missedReport: jest.fn(async () => MISSED_REPORT),
    });
    await render(<PersonRecordScreen pairingId={PAIRING} repository={repo} />);
    expect(await screen.findByText("Rosa's dose record")).toBeTruthy();
    expect(screen.getByText("View only. You can't add, edit, confirm or skip anything.")).toBeTruthy();
    expect(await screen.findByLabelText(/^86% taken on time/)).toBeTruthy();
    expect(await screen.findByText('Showing 1 of 1 dose')).toBeTruthy();
    for (const text of ['Save as PDF', 'Save this record', 'Compare', 'Patterns', 'Missed doses']) {
      expect(screen.queryByText(text)).toBeNull();
    }
    expect(repo.context).toHaveBeenCalledWith(SCOPE);
    expect(repo.summary).toHaveBeenCalledWith(SCOPE, '2026-09-21', '2026-09-27');
    expect(repo.history).toHaveBeenCalledWith(SCOPE, expect.any(Object));
    expect(repo.trend).not.toHaveBeenCalled();
    // The weekly report is the primary user's only (it-14 C95): never read or shown here.
    expect(repo.missedReport).not.toHaveBeenCalled();
    expect(screen.queryByText('Your weekly missed-dose report is ready')).toBeNull();
    expect(screen.getByRole('link', { name: "Back to Rosa's medicines" })).toBeTruthy();
  });

  it('shows the access-lost text when the arrangement ends', async () => {
    const repo = fakeRecordRepo({ context: jest.fn(async () => Promise.reject(new ReadError('accessLost', 'x'))) });
    await render(<PersonRecordScreen pairingId={PAIRING} repository={repo} />);
    expect(await screen.findByText(accessLostMessage('this person'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to people' })).toBeTruthy();
  });

  it('switches to lost access when a later read is refused', async () => {
    const repo = fakeRecordRepo({ summary: jest.fn(async () => Promise.reject(new ReadError('accessLost', 'x'))) });
    await render(<PersonRecordScreen pairingId={PAIRING} repository={repo} />);
    expect(await screen.findByText(accessLostMessage(CONTEXT.displayName))).toBeTruthy();
  });

  it('never looks up an id the backend could not have made', async () => {
    const repo = fakeRecordRepo();
    await render(<PersonRecordScreen pairingId="" repository={repo} />);
    expect(await screen.findByText(accessLostMessage('this person'))).toBeTruthy();
    expect(repo.context).not.toHaveBeenCalled();
  });

  it('a pairing id the server could never have made shows lost access, with no call', async () => {
    const gateway = fakeRecordGateway();
    const repo = new SupabaseRecordRepository(gateway, fakeHub());
    await render(<PersonRecordScreen pairingId="not-a-uuid" repository={repo} />);
    expect(await screen.findByText(accessLostMessage('this person'))).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Back to people' })).toBeTruthy();
    expect(gateway.context).not.toHaveBeenCalled();
  });
});

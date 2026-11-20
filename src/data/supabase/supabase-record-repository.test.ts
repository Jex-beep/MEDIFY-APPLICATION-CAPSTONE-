import type { HistoryQuery } from '../record-types';

import { SupabaseRecordRepository } from './supabase-record-repository';
import {
  dbError,
  fakeHub,
  fakeRecordGateway,
  MED_ID,
  missedReportRow,
  networkError,
  ok,
  PAIRING_ID,
  recordHistoryRow,
} from './test-helpers';

const SELF = { kind: 'self' } as const;
const COMPANION = { kind: 'companion', pairingId: PAIRING_ID } as const;
const QUERY: HistoryQuery = { from: '2026-09-14', to: '2026-09-20', sort: 'dateDesc', offset: 0, limit: 25 };

function setup(overrides: Parameters<typeof fakeRecordGateway>[0] = {}) {
  const gateway = fakeRecordGateway(overrides);
  const hub = fakeHub();
  return { gateway, hub, repo: new SupabaseRecordRepository(gateway, hub) };
}

describe('SupabaseRecordRepository', () => {
  it('reads the context, summary and trend', async () => {
    const { repo, gateway } = setup();
    expect((await repo.context(SELF)).localToday).toBe('2026-09-21');
    expect(gateway.context).toHaveBeenCalledWith(null);
    expect((await repo.summary(COMPANION, '2026-09-14', '2026-09-20')).totals.onTime).toBe(13);
    expect(gateway.summary).toHaveBeenCalledWith('2026-09-14', '2026-09-20', PAIRING_ID);
    expect(await repo.trend('2026-07-01', '2026-09-30', 'month')).toHaveLength(1);
    expect(gateway.trend).toHaveBeenCalledWith('2026-07-01', '2026-09-30', 'month');
  });

  it('maps the history query to snake_case arguments', async () => {
    const { repo, gateway } = setup();
    const page = await repo.history(COMPANION, {
      ...QUERY,
      medicationId: MED_ID,
      outcome: 'notConfirmed',
      search: '  met ',
      sort: 'status',
      offset: 25,
    });
    expect(page.total).toBe(1);
    expect(gateway.history).toHaveBeenCalledWith({
      p_from: '2026-09-14',
      p_to: '2026-09-20',
      p_medication_id: MED_ID,
      p_outcome: 'not_confirmed',
      p_search: 'met',
      p_sort: 'status',
      p_limit: 25,
      p_offset: 25,
      p_pairing_id: PAIRING_ID,
    });
    await repo.history(SELF, { ...QUERY, outcome: 'asNeeded' });
    expect(gateway.history).toHaveBeenLastCalledWith(expect.objectContaining({ p_outcome: 'as_needed' }));
    await repo.history(SELF, { ...QUERY, sort: 'dateAsc', outcome: 'onTime' });
    expect(gateway.history).toHaveBeenLastCalledWith(
      expect.objectContaining({ p_sort: 'date_asc', p_outcome: 'on_time', p_search: null, p_medication_id: null, p_pairing_id: null }),
    );
  });

  it('refuses bad arguments with no call', async () => {
    const { repo, gateway } = setup();
    await expect(repo.context({ kind: 'companion', pairingId: 'nope' })).rejects.toMatchObject({ kind: 'accessLost' });
    await expect(repo.summary({ kind: 'companion', pairingId: 'nope' }, '2026-09-14', '2026-09-20')).rejects.toMatchObject({ kind: 'accessLost' });
    await expect(repo.history({ kind: 'companion', pairingId: '' }, QUERY)).rejects.toMatchObject({ kind: 'accessLost' });
    await expect(repo.summary(SELF, '2026-09-20', '2026-09-14')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.summary(SELF, '2025-01-01', '2026-09-14')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.history(SELF, { ...QUERY, limit: 101 })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.history(SELF, { ...QUERY, search: 'x'.repeat(61) })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.history(SELF, { ...QUERY, medicationId: 'metformin' })).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.trend('2026-06-01', '2026-09-01', 'week')).rejects.toMatchObject({ kind: 'invalid' });
    expect(gateway.context).not.toHaveBeenCalled();
    expect(gateway.summary).not.toHaveBeenCalled();
    expect(gateway.history).not.toHaveBeenCalled();
    expect(gateway.trend).not.toHaveBeenCalled();
  });

  it('fails the whole read on one bad row', async () => {
    const { repo } = setup({
      history: jest.fn(async () => ok({ total: 2, rows: [recordHistoryRow(), recordHistoryRow({ local_time: 'x' })] })),
      context: jest.fn(async () => ok({})),
    });
    await expect(repo.history(SELF, QUERY)).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.context(SELF)).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('turns server errors into plain read errors', async () => {
    const { repo } = setup({
      summary: jest.fn(async () => dbError('MDP01')),
      context: jest.fn(async () => networkError),
      trend: jest.fn(async () => dbError('MDV01')),
    });
    await expect(repo.summary(COMPANION, '2026-09-14', '2026-09-20')).rejects.toMatchObject({ kind: 'accessLost' });
    await expect(repo.context(SELF)).rejects.toMatchObject({
      kind: 'network',
      message: 'We could not reach Medify. Check your internet connection and try again.',
    });
    await expect(repo.trend('2026-07-01', '2026-09-30', 'month')).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('subscribes through the hub (no new realtime subscription)', () => {
    const { repo, hub } = setup();
    const listener = jest.fn();
    repo.subscribe(listener);
    expect(hub.listen).toHaveBeenCalledWith(listener);
  });
});

describe('SupabaseRecordRepository missed report (it-14)', () => {
  it("reads the caller's own report, or none", async () => {
    const { repo, gateway } = setup();
    expect(await repo.missedReport()).toEqual({
      weekStart: '2026-09-14',
      weekEnd: '2026-09-20',
      compiledCount: 3,
      missedCount: 3,
      readAt: null,
    });
    expect(gateway.missedReport).toHaveBeenCalledWith();
    gateway.missedReport.mockResolvedValueOnce(ok(null));
    expect(await repo.missedReport()).toBeNull();
  });

  it('reads a malformed report as none', async () => {
    const { repo } = setup({ missedReport: jest.fn(async () => ok(missedReportRow({ missed_count: 'x' }))) });
    expect(await repo.missedReport()).toBeNull();
  });

  it('turns a failed read into a plain error', async () => {
    const { repo } = setup({ missedReport: jest.fn(async () => networkError) });
    await expect(repo.missedReport()).rejects.toMatchObject({ kind: 'network' });
    const signedOut = setup({ missedReport: jest.fn(async () => dbError('42501')) });
    await expect(signedOut.repo.missedReport()).rejects.toMatchObject({ kind: 'db' });
  });

  it('marks a week read with the Monday as p_week_start', async () => {
    const { repo, gateway } = setup();
    await expect(repo.markMissedReportRead('2026-09-14')).resolves.toBeUndefined();
    expect(gateway.markMissedReportRead).toHaveBeenCalledWith('2026-09-14');
    gateway.markMissedReportRead.mockResolvedValueOnce(ok({ marked: false }));
    await expect(repo.markMissedReportRead('2026-09-07')).resolves.toBeUndefined();
  });

  it('refuses a week that is not a Monday with no call, and reports a failed mark', async () => {
    const { repo, gateway } = setup({ markMissedReportRead: jest.fn(async () => networkError) });
    await expect(repo.markMissedReportRead('2026-09-15')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.markMissedReportRead('nope')).rejects.toMatchObject({ kind: 'invalid' });
    expect(gateway.markMissedReportRead).not.toHaveBeenCalled();
    await expect(repo.markMissedReportRead('2026-09-14')).rejects.toMatchObject({ kind: 'network' });
  });
});


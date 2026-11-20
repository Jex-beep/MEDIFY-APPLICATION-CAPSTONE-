import { weekOf } from '@/domain/record-range';

import { buildCompanionScenario, ELENA_PAIRING_ID } from './companion-scenarios';
import { MockCompanionStore } from './mock-companion-store';
import { MockDoseRepository } from './mock-dose-repository';
import { MockRecordRepository } from './mock-record-repository';
import { MockStore } from './mock-store';
import { buildScenario, type ScenarioName } from './scenarios';
import { at, DAY, fakeClock, KEY } from './test-helpers';

const SELF = { kind: 'self' } as const;
const WEEK = weekOf(KEY);

function setup(name: ScenarioName = 'record') {
  const clock = fakeClock();
  const store = new MockStore(buildScenario(name, DAY));
  const companions = new MockCompanionStore(buildCompanionScenario(name, DAY));
  const doses = new MockDoseRepository(clock, store, name, () => companions.companionActiveSince(), () => DAY);
  return { clock, store, companions, doses, repo: new MockRecordRepository(store, companions, clock) };
}

describe('MockRecordRepository (record scenario)', () => {
  it('has four weeks of history with every outcome, and a withdrawn dose', async () => {
    const { repo } = setup();
    const s = await repo.summary(SELF, '2026-08-19', '2026-09-15');
    expect(s.totals.onTime).toBeGreaterThan(100);
    expect(s.totals.late).toBeGreaterThan(0);
    expect(s.totals.skipped).toBeGreaterThan(0);
    expect(s.totals.notConfirmed).toBeGreaterThan(0);
    const missed = await repo.history(SELF, { from: '2026-08-19', to: '2026-09-15', outcome: 'notConfirmed', sort: 'dateDesc', offset: 0, limit: 100 });
    expect(missed.rows.some((r) => r.withdrawnTime !== null)).toBe(true);
    expect(missed.rows.every((r) => r.outcome === 'notConfirmed')).toBe(true);
  });

  it('History lists as-needed intakes as asNeeded; summary and trend never count them (it-9 D6)', async () => {
    const { repo, store } = setup();
    const query = { from: '2026-09-15', to: KEY, sort: 'dateDesc', offset: 0, limit: 100 } as const;
    const intakes = await repo.history(SELF, { ...query, outcome: 'asNeeded' });
    expect(intakes.total).toBe(2);
    expect(intakes.rows.map((r) => `${r.medicationName} ${r.day} ${r.localTime} ${r.confirmedTime} ${r.period}`)).toEqual([
      'Paracetamol 2026-09-16 07:40 07:40 morning',
      'Paracetamol 2026-09-15 21:10 21:10 evening',
    ]);
    expect(intakes.rows.every((r) => r.window === null && r.skippedTime === null && r.withdrawnTime === null)).toBe(true);
    const all = await repo.history(SELF, query);
    expect(all.rows.filter((r) => r.outcome === 'asNeeded')).toHaveLength(2);
    const byStatus = await repo.history(SELF, { ...query, sort: 'status' });
    expect(byStatus.rows.slice(-2).every((r) => r.outcome === 'asNeeded')).toBe(true);

    const before = await repo.summary(SELF, '2026-09-15', KEY);
    expect(before.byMedicine.map((m) => m.name)).not.toContain('Paracetamol');
    store.update((d) => ({ ...d, intakes: [] }));
    expect(await repo.summary(SELF, '2026-09-15', KEY)).toEqual(before);
    expect((await repo.trend('2026-09-01', KEY, 'week')).map((t) => t.name)).not.toContain('Paracetamol');
  });

  it('a withdrawn intake is not listed, and its medicine leaves the context when none stands', async () => {
    const { repo, store } = setup();
    store.update((d) => ({ ...d, intakes: d.intakes.map((i) => ({ ...i, withdrawnAt: i.takenAt })) }));
    const page = await repo.history(SELF, { from: '2026-09-15', to: KEY, outcome: 'asNeeded', sort: 'dateDesc', offset: 0, limit: 100 });
    expect(page.total).toBe(0);
    expect((await repo.context(SELF)).medicines.map((m) => m.name)).not.toContain('Paracetamol');
  });

  it('gives the context: today, the first day and the medicines with a record', async () => {
    const { repo } = setup();
    const c = await repo.context(SELF);
    expect(c.localToday).toBe(KEY);
    expect(c.earliestDay).toBe('2026-08-17');
    expect(c.medicines.map((m) => `${m.name}${m.isStopped ? ' (stopped)' : ''}`)).toEqual([
      'Amlodipine',
      'Amoxicillin',
      'Metformin',
      'Paracetamol',
      'Prednisone (stopped)',
      'Vitamin D',
    ]);
  });

  it('counts a confirm and a skip on Today at once (parity)', async () => {
    const { repo, doses, clock } = setup();
    const before = (await repo.summary(SELF, WEEK.from, WEEK.to)).totals;
    const due = (await doses.getDay(DAY)).doses.find((d) => d.state === 'due');
    expect(due?.medication.name).toBe('Vitamin D');
    await doses.confirm(due?.id ?? '', { late: false });
    expect((await repo.summary(SELF, WEEK.from, WEEK.to)).totals.onTime).toBe(before.onTime + 1);

    clock.set(at(13, 30));
    const afternoon = (await doses.getDay(DAY)).doses.find((d) => d.state === 'due');
    expect(afternoon?.medication.name).toBe('Amoxicillin');
    const mid = (await repo.summary(SELF, WEEK.from, WEEK.to)).totals;
    await doses.skip(afternoon?.id ?? '');
    expect((await repo.summary(SELF, WEEK.from, WEEK.to)).totals.skipped).toBe(mid.skipped + 1);
  });

  it('never counts a future dose or one still inside its time', async () => {
    const { repo, doses } = setup();
    const today = await repo.history(SELF, { from: KEY, to: KEY, sort: 'dateAsc', offset: 0, limit: 100 });
    const views = (await doses.getDay(DAY)).doses;
    const open = views.filter((v) => v.state === 'notYetOpen' || v.state === 'due').map((v) => v.id);
    expect(open.length).toBeGreaterThan(0);
    expect(today.rows.some((r) => open.includes(r.id))).toBe(false);
    expect(today.rows.map((r) => `${r.medicationName} ${r.localTime} ${r.outcome}`)).toEqual([
      'Amoxicillin 06:00 notConfirmed',
      // An as-needed intake is a History row too (it-9 D6).
      'Paracetamol 07:40 asNeeded',
      'Metformin 08:00 onTime',
      'Amlodipine 09:00 notConfirmed',
    ]);
  });

  it('builds a trend and checks its arguments', async () => {
    const { repo } = setup();
    const t = await repo.trend('2026-08-01', '2026-09-30', 'month');
    expect(t.map((s) => s.name)).toContain('Metformin');
    await expect(repo.trend('2026-06-01', '2026-09-30', 'week')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.summary(SELF, '2026-09-20', '2026-09-14')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(repo.history(SELF, { from: KEY, to: KEY, sort: 'dateAsc', offset: 0, limit: 0 })).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('notifies on dose and companion changes', () => {
    const { repo, store, companions } = setup();
    const listener = jest.fn();
    const off = repo.subscribe(listener);
    store.replace(store.get());
    companions.replace(companions.get());
    expect(listener).toHaveBeenCalledTimes(2);
    off();
    store.replace(store.get());
    expect(listener).toHaveBeenCalledTimes(2);
  });
});

describe('MockRecordRepository (companion scope)', () => {
  it("shows Elena's decided doses today only", async () => {
    const { repo } = setup('companions');
    const scope = { kind: 'companion', pairingId: ELENA_PAIRING_ID } as const;
    expect((await repo.context(scope)).displayName).toBe('Elena');
    const s = await repo.summary(scope, WEEK.from, WEEK.to);
    expect(s.totals).toEqual({ onTime: 1, late: 0, skipped: 0, notConfirmed: 1 });
    const page = await repo.history(scope, { ...WEEK, sort: 'dateAsc', offset: 0, limit: 25 });
    expect(page.rows.map((r) => [r.medicationName, r.confirmedTime])).toEqual([
      ['Metformin', '08:04'],
      ['Metformin', null],
    ]);
  });

  it('an unknown or empty pairing is lost access or invalid', async () => {
    const { repo } = setup('companions');
    await expect(repo.summary({ kind: 'companion', pairingId: 'pairing-nobody' }, WEEK.from, WEEK.to)).rejects.toMatchObject({
      kind: 'accessLost',
    });
    await expect(repo.context({ kind: 'companion', pairingId: '' })).rejects.toMatchObject({ kind: 'accessLost' });
  });
});

describe('MockRecordRepository missed report (it-14)', () => {
  it("reports last week's not-confirmed doses and marks the week read", async () => {
    const { repo, clock } = setup();
    clock.set(at(10));
    const missed = await repo.history(SELF, { from: '2026-09-07', to: '2026-09-13', outcome: 'notConfirmed', sort: 'dateAsc', offset: 0, limit: 100 });
    expect(missed.total).toBeGreaterThan(0);
    const report = await repo.missedReport();
    expect(report).toEqual({
      weekStart: '2026-09-07',
      weekEnd: '2026-09-13',
      compiledCount: missed.total,
      missedCount: missed.total,
      readAt: null,
    });
    await repo.markMissedReportRead('2026-09-07');
    expect((await repo.missedReport())?.readAt).toEqual(at(10));
    await expect(repo.markMissedReportRead('2026-09-08')).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('has no report with no history', async () => {
    const { repo } = setup('empty');
    expect(await repo.missedReport()).toBeNull();
  });
});


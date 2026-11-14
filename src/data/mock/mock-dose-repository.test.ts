import { createScenarioClock } from './mock-clock';
import { MockDoseRepository } from './mock-dose-repository';
import { MockStore } from './mock-store';
import { buildScenario, isScenarioName, type ScenarioData } from './scenarios';
import { at, DAY, fakeClock, fixed, KEY, medicine } from './test-helpers';

/** Metformin "a" (high) with doses at the given times, and Losartan "b" at 07:00. */
function medicines(aTimes: readonly string[] = ['07:00', '08:00']) {
  const medA = medicine({
    id: 'a',
    name: 'Metformin',
    regimen: { type: 'daily', slots: aTimes.map((t, i) => fixed(`a${i + 1}`, t)) },
  });
  const medB = medicine({
    id: 'b',
    name: 'Losartan',
    regimen: { type: 'daily', slots: [fixed('b1', '07:00')] },
  });
  return [medA, medB];
}

function data(overrides: Partial<ScenarioData> = {}): ScenarioData {
  return {
    baseTime: at(7, 10),
    intakes: [],
    profile: { id: 'p', displayName: 'Rosa' },
    medicines: medicines(),
    events: [],
    ...overrides,
  };
}

function setup(overrides: Partial<ScenarioData> = {}) {
  const clock = fakeClock();
  const store = new MockStore(data(overrides));
  const repo = new MockDoseRepository(clock, store);
  return { clock, repo, store };
}

describe('MockDoseRepository confirm', () => {
  it('records a due dose and rejects a second confirm with ALREADY_RECORDED', async () => {
    const { repo } = setup();
    const first = await repo.confirm(`a1@${KEY}`, { late: false });
    expect(first.ok && first.data.state).toBe('loggedRecently');
    const second = await repo.confirm(`a1@${KEY}`, { late: false });
    expect(!second.ok && second.error.code).toBe('ALREADY_RECORDED');
    expect(repo.getEvents()).toHaveLength(1);
  });

  it('rejects the next dose of the same medicine inside the guard with GUARD_ACTIVE', async () => {
    const { clock, repo } = setup();
    clock.set(at(7, 10));
    const first = await repo.confirm(`a1@${KEY}`, { late: false });
    expect(first.ok).toBe(true);
    // Guard length = min(2 h, (08:00 - 07:00) / 2) = 30 min from 07:10, so it ends at 07:40.
    clock.set(at(7, 30));
    const day = await repo.getDay(DAY);
    expect(day.doses.find((d) => d.id === `a2@${KEY}`)?.state).toBe('guardBlocked');
    const result = await repo.confirm(`a2@${KEY}`, { late: false });
    expect(!result.ok && result.error.code).toBe('GUARD_ACTIVE');
    expect(!result.ok && result.error.message).toContain('7:10\u00A0am');
    clock.set(at(7, 40));
    expect((await repo.confirm(`a2@${KEY}`, { late: false })).ok).toBe(true);
  });

  it('starts a two-hour guard from a late confirmation of an early dose', async () => {
    const { clock, repo } = setup({ medicines: medicines(['07:00', '12:00']) });
    // 07:00 dose confirmed late at 11:50; next dose 12:00 → length min(2 h, 2.5 h) = 2 h.
    clock.set(at(11, 50));
    const late = await repo.confirm(`a1@${KEY}`, { late: true });
    expect(late.ok && late.data.state).toBe('confirmedLate');
    clock.set(at(12, 10));
    const day = await repo.getDay(DAY);
    const next = day.doses.find((d) => d.id === `a2@${KEY}`);
    expect(next?.state).toBe('guardBlocked');
    expect(next?.guardEndsAt).toEqual(at(13, 50));
  });

  it('does not let a guard on one medicine block another', async () => {
    const { repo } = setup();
    await repo.confirm(`a1@${KEY}`, { late: false });
    const result = await repo.confirm(`b1@${KEY}`, { late: false });
    expect(result.ok).toBe(true);
  });

  it('rejects confirm after skip', async () => {
    const { repo } = setup();
    const skipped = await repo.skip(`a1@${KEY}`);
    expect(skipped.ok && skipped.data.state).toBe('skipped');
    const result = await repo.confirm(`a1@${KEY}`, { late: false });
    expect(!result.ok && result.error.code).toBe('ALREADY_RECORDED');
  });

  it('rejects a dose that is not open yet with NOT_OPEN_YET', async () => {
    const { clock, repo } = setup();
    clock.set(at(6, 30));
    const result = await repo.confirm(`a2@${KEY}`, { late: false });
    expect(!result.ok && result.error.code).toBe('NOT_OPEN_YET');
  });

  it('records a late confirmation before the deadline', async () => {
    const { clock, repo } = setup();
    clock.set(at(7, 30));
    const plain = await repo.confirm(`b1@${KEY}`, { late: false });
    expect(!plain.ok && plain.error.code).toBe('ALREADY_RECORDED');
    const result = await repo.confirm(`b1@${KEY}`, { late: true });
    expect(result.ok && result.data.state).toBe('confirmedLate');
  });

  it('rejects a late confirmation after the deadline with LATE_WINDOW_CLOSED', async () => {
    const { clock, repo } = setup();
    // a1 is not confirmed; its late deadline is the next dose at 08:00.
    clock.set(at(8, 5));
    const result = await repo.confirm(`a1@${KEY}`, { late: true });
    expect(!result.ok && result.error.code).toBe('LATE_WINDOW_CLOSED');
    // MDL01 never claims that a companion was told (it-4 C22).
    expect(!result.ok && result.error.message).toBe('It is now too late to record this dose as taken.');
  });

  it('rejects a late confirmation while the same medicine is guarded', async () => {
    const { clock, repo } = setup({ medicines: medicines(['07:00', '12:00']) });
    clock.set(at(11, 0));
    await repo.confirm(`a2@${KEY}`, { late: false });
    clock.set(at(11, 10));
    // a1 is still inside its late window (until 12:00) but a2 started a guard at 11:00.
    const result = await repo.confirm(`a1@${KEY}`, { late: true });
    expect(!result.ok && result.error.code).toBe('GUARD_ACTIVE');
  });

  it('shows when a late confirmation opens while the same medicine is guarded', async () => {
    const { clock, repo } = setup({ medicines: medicines(['07:00', '12:00']) });
    clock.set(at(11, 0));
    await repo.confirm(`a2@${KEY}`, { late: false });
    clock.set(at(11, 10));
    const view = (await repo.getDay(DAY)).doses.find((d) => d.id === `a1@${KEY}`);
    expect(view?.state).toBe('notConfirmed');
    // Guard: min(2 h, (24:00 - 12:00) / 2) from 11:00 = 13:00, after the 12:00 late deadline.
    expect(view?.lateOpensAt).toEqual(at(13));
    const result = await repo.confirm(`a1@${KEY}`, { late: true });
    expect(!result.ok && result.error.code).toBe('GUARD_ACTIVE');
  });

  it('returns NOT_FOUND for unknown ids', async () => {
    const { repo } = setup();
    expect((await repo.confirm('nope', { late: false })).ok).toBe(false);
    const result = await repo.skip(`zz@${KEY}`);
    expect(!result.ok && result.error.code).toBe('NOT_FOUND');
    expect((await repo.withdraw('bad')).ok).toBe(false);
  });
});

describe('MockDoseRepository skip', () => {
  it('only skips due doses', async () => {
    const { clock, repo } = setup();
    clock.set(at(5, 30));
    const early = await repo.skip(`a1@${KEY}`);
    expect(!early.ok && early.error.code).toBe('NOT_OPEN_YET');
    clock.set(at(7, 10));
    await repo.confirm(`a1@${KEY}`, { late: false });
    const logged = await repo.skip(`a1@${KEY}`);
    expect(!logged.ok && logged.error.code).toBe('ALREADY_RECORDED');
    const blocked = await repo.skip(`a2@${KEY}`);
    expect(!blocked.ok && blocked.error.code).toBe('GUARD_ACTIVE');
    clock.set(at(7, 30));
    expect((await repo.skip(`b1@${KEY}`)).ok).toBe(false);
  });

  it('rejects skipping twice', async () => {
    const { repo } = setup();
    await repo.skip(`a1@${KEY}`);
    const again = await repo.skip(`a1@${KEY}`);
    expect(!again.ok && again.error.code).toBe('ALREADY_RECORDED');
  });
});

describe('MockDoseRepository withdraw', () => {
  it('returns a dose to due inside the guard and keeps the withdrawn event', async () => {
    const { repo } = setup();
    await repo.confirm(`a1@${KEY}`, { late: false });
    const result = await repo.withdraw(`a1@${KEY}`);
    expect(result.ok && result.data.state).toBe('due');
    expect(repo.getEvents().map((e) => e.status)).toEqual(['confirmed', 'withdrawn']);
  });

  it('returns a dose to due after grace without alerting, so it can be confirmed', async () => {
    const { clock, repo } = setup();
    await repo.confirm(`b1@${KEY}`, { late: false });
    clock.set(at(7, 30));
    const result = await repo.withdraw(`b1@${KEY}`);
    expect(result.ok && result.data.state).toBe('due');
    expect(result.ok && result.data.companionNotifiedAt).toBeUndefined();
    const confirmed = await repo.confirm(`b1@${KEY}`, { late: false });
    expect(confirmed.ok && confirmed.data.state).toBe('loggedRecently');
    expect(repo.getEvents().map((e) => e.status)).toEqual(['confirmed', 'withdrawn', 'confirmed']);
  });

  it('lets a dose undone after grace be skipped', async () => {
    const { clock, repo } = setup();
    await repo.confirm(`b1@${KEY}`, { late: false });
    clock.set(at(7, 30));
    await repo.withdraw(`b1@${KEY}`);
    const skipped = await repo.skip(`b1@${KEY}`);
    expect(skipped.ok && skipped.data.state).toBe('skipped');
  });

  it('rejects undo after the guard with UNDO_EXPIRED', async () => {
    const { clock, repo } = setup();
    await repo.confirm(`b1@${KEY}`, { late: false });
    clock.set(at(9, 30));
    const result = await repo.withdraw(`b1@${KEY}`);
    expect(!result.ok && result.error.code).toBe('UNDO_EXPIRED');
  });
});

describe('MockDoseRepository subscriptions and scenarios', () => {
  it('notifies listeners after writes until unsubscribed', async () => {
    const { repo } = setup();
    const listener = jest.fn();
    const unsubscribe = repo.subscribe(listener);
    await repo.confirm(`a1@${KEY}`, { late: false });
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    await repo.skip(`b1@${KEY}`);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('loads the morning scenario with counters 8 / 2 / 0', async () => {
    const clock = createScenarioClock(DAY, () => 0);
    const repo = MockDoseRepository.forScenario(clock, 'morning', DAY);
    const day = await repo.getDay(clock.now());
    const states = day.doses.map((d) => d.state);
    expect(day.profile.displayName).toBe('Rosa');
    expect(day.doses).toHaveLength(10);
    expect(states.filter((s) => s === 'loggedRecently')).toHaveLength(2);
    expect(states.filter((s) => s === 'due')).toHaveLength(1);
    expect(states.filter((s) => s === 'notYetOpen')).toHaveLength(7);
  });

  it('loads the evening scenario with the expected states', async () => {
    const clock = createScenarioClock(DAY, () => 0);
    const repo = MockDoseRepository.forScenario(clock, 'morning', DAY);
    const listener = jest.fn();
    repo.subscribe(listener);
    repo.loadScenario('evening');
    expect(listener).toHaveBeenCalled();
    const day = await repo.getDay(clock.now());
    const byName = (name: string) =>
      day.doses.filter((d) => d.medication.name === name).map((d) => d.state);
    expect(byName('Vitamin D')).toEqual(['notConfirmed']);
    expect(byName('Losartan')).toEqual(['confirmed', 'confirmedLate']);
    expect(byName('Melatonin')).toEqual(['skipped']);
    expect(byName('Metformin')).toEqual(['due']);
    expect(byName('Amlodipine')).toEqual(['notYetOpen']);
  });

  it('loads the empty scenario', async () => {
    const clock = createScenarioClock(DAY, () => 0);
    const repo = MockDoseRepository.forScenario(clock, 'empty', DAY);
    expect((await repo.getDay(clock.now())).doses).toEqual([]);
  });

  it('claims "your companion was told" only while a companion is active (it-4 D12)', async () => {
    const clock = createScenarioClock(DAY, () => 0);
    const evening = MockDoseRepository.forScenario(clock, 'evening', DAY);
    const vitaminD = (await evening.getDay(clock.now())).doses.find((d) => d.medication.name === 'Vitamin D');
    expect(vitaminD?.companionNotifiedAt).toEqual(at(7, 45));
    expect(vitaminD?.companionWillHearLate).toBe(true);
    // A custom store has no companion: no card may claim one.
    const { clock: c2, repo } = setup();
    c2.set(at(9));
    const lonely = (await repo.getDay(at(9))).doses.filter((d) => d.state === 'notConfirmed');
    expect(lonely.length).toBeGreaterThan(0);
    expect(lonely.every((d) => d.companionNotifiedAt === undefined && !d.companionWillHearLate)).toBe(true);
  });

  it('loads the companions scenario: Rosa at 20:20 with Metformin not confirmed and told', async () => {
    const clock = createScenarioClock(DAY, () => 0);
    const repo = MockDoseRepository.forScenario(clock, 'companions', DAY);
    const day = await repo.getDay(clock.now());
    const metformin = day.doses.find((d) => d.medication.name === 'Metformin');
    expect(metformin?.state).toBe('notConfirmed');
    expect(metformin?.companionNotifiedAt).toBeDefined();
  });
});

describe('scenario helpers', () => {
  it('validates scenario names', () => {
    expect(isScenarioName('evening')).toBe(true);
    expect(isScenarioName('night')).toBe(false);
    expect(isScenarioName(3)).toBe(false);
  });

  it('resolves event times against the given day', () => {
    const scenario = buildScenario('evening', DAY);
    expect(scenario.baseTime).toEqual(at(19, 55));
    expect(new Date(scenario.events[0].recordedAt)).toEqual(at(7, 45));
  });

  it('runs the scenario clock at real speed from its base', () => {
    let real = 1000;
    const clock = createScenarioClock(at(7), () => real);
    real += 60_000;
    expect(clock.now()).toEqual(at(7, 1));
    clock.reset(at(19));
    expect(clock.now()).toEqual(at(19));
  });
});

describe('MockDoseRepository.listBetween (it-10 D1)', () => {
  it('lists the doses scheduled between two instants, across midnight', async () => {
    const { repo, clock } = setup();
    clock.set(at(7, 30));
    const doses = await repo.listBetween(at(7, 30), at(7, 30, 1));
    expect(doses.map((d) => d.scheduledAt)).toEqual([at(8), at(7, 0, 1), at(7, 0, 1)]);
  });

  it('is empty for an empty range', async () => {
    const { repo } = setup();
    expect(await repo.listBetween(at(9), at(9))).toEqual([]);
  });
});

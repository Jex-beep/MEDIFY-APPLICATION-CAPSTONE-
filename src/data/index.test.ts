import { mockControls, repositories, resolveScenario } from './index';

describe('data index', () => {
  it('falls back to the morning scenario for unknown values', () => {
    expect(resolveScenario(undefined)).toBe('morning');
    expect(resolveScenario('<script>')).toBe('morning');
    expect(resolveScenario('evening')).toBe('evening');
    expect(resolveScenario('companions')).toBe('companions');
  });

  it('exposes repositories and lets dev tools switch scenarios', async () => {
    expect(mockControls.currentScenario()).toBe('morning');
    mockControls.loadScenario('empty');
    expect(mockControls.currentScenario()).toBe('empty');
    const day = await repositories.doses.getDay(repositories.clock.now());
    expect(day.doses).toEqual([]);
  });

  it('loads the companions scenario into the companion and notice repositories', async () => {
    mockControls.loadScenario('companions');
    const overview = await repositories.companions.overview();
    expect(overview.myCompanion?.counterpartName).toBe('Miguel');
    expect(overview.incoming.map((p) => p.counterpartName)).toEqual(['Elena']);
    expect(overview.myRequest?.invitedPhone).toBe('+639170000011');
    expect(overview.lookingOutFor.map((p) => p.counterpartName)).toEqual(['Elena']);
    const notices = await repositories.notices.list();
    expect(notices.map((n) => n.kind)).toEqual(['doseNotConfirmed', 'doseConfirmedLate']);
    mockControls.loadScenario('empty');
    expect((await repositories.companions.overview()).myCompanion).toBeNull();
  });
});

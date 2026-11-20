import { authRepository, dataSource, mockControls, offline, repositories, resolveScenario, sessionHooks } from './index';

describe('data index', () => {
  it('falls back to the morning scenario for unknown values', () => {
    expect(resolveScenario(undefined)).toBe('morning');
    expect(resolveScenario('<script>')).toBe('morning');
    expect(resolveScenario('evening')).toBe('evening');
    expect(resolveScenario('companions')).toBe('companions');
    expect(resolveScenario('record')).toBe('record');
    expect(resolveScenario('admin')).toBe('admin');
  });

  it('uses the mock under test, where the session hooks do nothing and offline mode is unsupported', () => {
    expect(dataSource).toBe('mock');
    expect(() => {
      sessionHooks.onSignedOut();
      sessionHooks.autoRefresh.start();
      sessionHooks.autoRefresh.stop();
    }).not.toThrow();
    expect(offline.snapshot().isSupported).toBe(false);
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
    expect(notices.map((n) => n.kind)).toEqual(['doseNotConfirmed', 'doseConfirmedLate', 'companionDeleted']);
    mockControls.loadScenario('empty');
    expect((await repositories.companions.overview()).myCompanion).toBeNull();
  });

  it('loads the record scenario: Record has history, and empty has none', async () => {
    mockControls.loadScenario('record');
    expect(mockControls.currentScenario()).toBe('record');
    const context = await repositories.record.context({ kind: 'self' });
    expect(context.medicines.length).toBeGreaterThan(0);
    const page = await repositories.record.history(
      { kind: 'self' },
      { from: context.earliestDay ?? context.localToday, to: context.localToday, sort: 'dateDesc', offset: 0, limit: 5 },
    );
    expect(page.total).toBeGreaterThan(50);
    mockControls.loadScenario('empty');
    expect((await repositories.record.context({ kind: 'self' })).medicines).toEqual([]);
  });

  it('loads the admin scenario: an administrator is signed in, with the admin fixtures (it-7)', async () => {
    mockControls.loadScenario('admin');
    expect(mockControls.currentScenario()).toBe('admin');
    const profile = await authRepository.getProfile();
    expect(profile?.isAdmin).toBe(true);
    expect(profile?.displayName).toBe('Jo Dela Cruz');
    const page = await repositories.admin.listAccounts({ search: '', state: null, registeredFrom: null, limit: 25, offset: 0 });
    expect(page.total).toBe(8);
    mockControls.loadScenario('morning');
    expect((await authRepository.getProfile())?.isAdmin).toBe(false);
  });
});

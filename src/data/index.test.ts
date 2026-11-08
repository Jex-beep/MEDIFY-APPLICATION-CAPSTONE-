import { mockControls, repositories, resolveScenario } from './index';

describe('data index', () => {
  it('falls back to the morning scenario for unknown values', () => {
    expect(resolveScenario(undefined)).toBe('morning');
    expect(resolveScenario('<script>')).toBe('morning');
    expect(resolveScenario('evening')).toBe('evening');
  });

  it('exposes repositories and lets dev tools switch scenarios', async () => {
    expect(mockControls.currentScenario()).toBe('morning');
    mockControls.loadScenario('empty');
    expect(mockControls.currentScenario()).toBe('empty');
    const day = await repositories.doses.getDay(repositories.clock.now());
    expect(day.doses).toEqual([]);
  });
});

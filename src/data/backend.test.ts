import { systemClock } from './backend';

describe('systemClock', () => {
  it('reads the device clock on every call', () => {
    jest.useFakeTimers({ now: new Date('2026-11-20T08:00:00Z') });
    try {
      expect(systemClock.now().toISOString()).toBe('2026-11-20T08:00:00.000Z');
      jest.setSystemTime(new Date('2026-11-20T08:05:00Z'));
      expect(systemClock.now().toISOString()).toBe('2026-11-20T08:05:00.000Z');
    } finally {
      jest.useRealTimers();
    }
  });

  it('returns a new Date each time, so a caller cannot change the clock', () => {
    const first = systemClock.now();
    first.setFullYear(2000);
    expect(systemClock.now().getFullYear()).not.toBe(2000);
  });
});

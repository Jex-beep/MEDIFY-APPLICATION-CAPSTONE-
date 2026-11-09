import { countdownLabel, RESEND_SECONDS, secondsLeft } from './resend-timer';

describe('resend timer (plan D13)', () => {
  it('counts down from 60 seconds and labels it m:ss', () => {
    expect(secondsLeft(0, 0)).toBe(RESEND_SECONDS);
    expect(secondsLeft(0, 18_400)).toBe(42);
    expect(countdownLabel(42)).toBe('0:42');
    expect(countdownLabel(60)).toBe('1:00');
    expect(countdownLabel(5)).toBe('0:05');
  });

  it('reaches 0 and never goes below', () => {
    expect(secondsLeft(0, 60_000)).toBe(0);
    expect(secondsLeft(0, 90_000)).toBe(0);
    expect(countdownLabel(-3)).toBe('0:00');
  });

  it('restarts from a new send time', () => {
    expect(secondsLeft(60_000, 61_000)).toBe(59);
    // A clock that goes backwards does not add time.
    expect(secondsLeft(60_000, 50_000)).toBe(60);
  });
});

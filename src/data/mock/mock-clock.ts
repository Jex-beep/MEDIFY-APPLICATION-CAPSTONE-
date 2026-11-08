import type { Clock } from '../repository';

export interface ScenarioClock extends Clock {
  /** Restart the clock from a new scenario base time. */
  reset(baseTime: Date): void;
}

/** A clock that starts at `baseTime` and then runs at real speed. */
export function createScenarioClock(
  baseTime: Date,
  realNow: () => number = Date.now,
): ScenarioClock {
  let base = baseTime.getTime();
  let startedAt = realNow();
  return {
    now: () => new Date(base + (realNow() - startedAt)),
    reset: (next: Date) => {
      base = next.getTime();
      startedAt = realNow();
    },
  };
}

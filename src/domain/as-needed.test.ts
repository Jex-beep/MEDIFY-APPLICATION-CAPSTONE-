import type { AsNeededDay, AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';

import { isRecent, minutesAgo, nextAsNeededBoundary, undoableIntake } from './as-needed';

const at = (h: number, m = 0, day = 13) => new Date(2026, 10, day, h, m);
const HOUR_MS = 3_600_000;

function intake(id: string, takenAt: Date): AsNeededIntake {
  return { id, medicationId: 'm1', takenAt, undoUntil: new Date(takenAt.getTime() + 2 * HOUR_MS) };
}

function medicine(todayIntakes: AsNeededIntake[], overrides: Partial<AsNeededMedicine> = {}): AsNeededMedicine {
  return {
    medicationId: 'm1', name: 'Paracetamol', dosage: '500 mg', form: 'tablet', mealRelation: 'none',
    lastTakenAt: todayIntakes[0]?.takenAt ?? null, todayIntakes, ...overrides,
  };
}

describe('isRecent (it-9 D2: the same edge as the server)', () => {
  it('is recent at 59 minutes and not at 60', () => {
    expect(isRecent(at(13, 1), at(14, 0), 60)).toBe(true);
    expect(isRecent(at(13, 0), at(14, 0), 60)).toBe(false);
    expect(isRecent(at(12, 0), at(14, 0), 60)).toBe(false);
  });

  it('is never recent with no intake, or when the question is turned off', () => {
    expect(isRecent(null, at(14), 60)).toBe(false);
    expect(isRecent(at(13, 59), at(14), 0)).toBe(false);
  });

  it('an intake the device clock puts in the future still counts as recent', () => {
    expect(isRecent(at(14, 2), at(14, 0), 60)).toBe(true);
  });
});

describe('minutesAgo', () => {
  it('counts whole minutes and never goes below zero', () => {
    expect(minutesAgo(at(13, 53), at(14, 5))).toBe(12);
    expect(minutesAgo(new Date(at(14, 4).getTime() + 30_000), at(14, 5))).toBe(0);
    expect(minutesAgo(at(14, 9), at(14, 5))).toBe(0);
  });
});

describe('undoableIntake', () => {
  it('is the newest of today while its Undo is open', () => {
    const med = medicine([intake('b', at(14, 5)), intake('a', at(9, 0))]);
    expect(undoableIntake(med, at(15))?.id).toBe('b');
    expect(undoableIntake(med, at(16, 5))).toBeNull();
  });

  it('never offers an older intake when the newest has expired, and nothing with no intakes', () => {
    const med = medicine([intake('b', at(9, 0)), intake('a', at(8, 30))]);
    expect(undoableIntake(med, at(11, 10))).toBeNull();
    expect(undoableIntake(medicine([]), at(11))).toBeNull();
  });
});

describe('nextAsNeededBoundary', () => {
  const day = (medicines: AsNeededMedicine[]): AsNeededDay => ({ medicines, recentMinutes: 60 });

  it('is the earliest future end of an Undo', () => {
    const d = day([medicine([intake('a', at(14, 5))]), medicine([intake('b', at(13, 0))], { medicationId: 'm2' })]);
    expect(nextAsNeededBoundary(d, at(14, 30))).toEqual(at(15, 0));
    expect(nextAsNeededBoundary(d, at(15, 30))).toEqual(at(16, 5));
  });

  it('is null when no Undo is open', () => {
    expect(nextAsNeededBoundary(day([medicine([intake('a', at(9))]), medicine([])]), at(14))).toBeNull();
    expect(nextAsNeededBoundary(day([]), at(14))).toBeNull();
  });
});

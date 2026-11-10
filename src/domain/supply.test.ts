import type { SupplyItem } from '@/data/supply-types';
import type { Regimen } from '@/data/types';

import {
  consume,
  dosesPerDay,
  EMPTY_LEDGER,
  isValidCount,
  isValidThreshold,
  recount,
  restore,
  sortSupply,
  supplyStatus,
  toSupplyState,
  validateSupplyCount,
  type SupplyLedger,
} from './supply';

const fixed = (id: string, time: string) => ({ id, timing: { kind: 'fixed' as const, time } });

describe('dosesPerDay (same cases as supply_verification S1)', () => {
  it.each<[string, Regimen, boolean, number | null]>([
    ['daily, 2 slots', { type: 'daily', slots: [fixed('a', '08:00'), fixed('b', '20:00')] }, false, 2],
    ['interval 8 h', { type: 'interval', intervalHours: 8, firstDoseTime: '06:00' }, false, 3],
    ['alternate day, 1 slot', { type: 'alternateDay', startDate: '2026-09-16', slots: [fixed('a', '09:00')] }, false, 0.5],
    ['tapering, 1 slot', { type: 'tapering', steps: [], slots: [fixed('a', '08:00')] }, false, 1],
    ['as needed', { type: 'asNeeded' }, false, null],
    ['stopped', { type: 'daily', slots: [fixed('a', '08:00')] }, true, null],
    ['no times', { type: 'daily', slots: [] }, false, null],
  ])('%s', (_label, regimen, stopped, want) => {
    expect(dosesPerDay(regimen, stopped)).toBe(want);
  });
});

describe('supplyStatus (same table as S1)', () => {
  it.each<[number, number | null, number, boolean, boolean, boolean]>([
    [4, 2, 3, true, true, false],
    [7, 2, 3, true, false, false],
    [6, 2, 3, true, true, false],
    [4, 2, 3, false, false, false],
    [0, 2, 3, true, true, true],
    [0, null, 3, true, false, true],
  ])('remaining %s, %s/day, %s days, tracked %s', (rem, dpd, th, tracked, low, out) => {
    const s = supplyStatus(dpd, rem, th, tracked);
    expect(s.isLow).toBe(low);
    expect(s.isOut).toBe(out);
  });

  it('days remaining rounds to one decimal, null without an estimate', () => {
    expect(supplyStatus(3, 4, 3, true).daysRemaining).toBe(1.3);
    expect(supplyStatus(null, 4, 3, true).daysRemaining).toBeNull();
  });
});

describe('toSupplyState', () => {
  const base = { isTracked: true, isOut: false, isAsNeeded: false, isLow: false };
  it.each([
    [{ ...base, isTracked: false, isOut: true }, 'notCounted'],
    [{ ...base, isOut: true, isAsNeeded: true }, 'out'],
    [{ ...base, isAsNeeded: true }, 'asNeeded'],
    [{ ...base, isLow: true }, 'low'],
    [base, 'ok'],
  ])('%o → %s', (input, want) => {
    expect(toSupplyState(input)).toBe(want);
  });
});

describe('the ledger follows D2 (same cases as S4)', () => {
  const tracked = (remaining: number): SupplyLedger => ({ remaining, tracked: true, takenByDose: {} });

  it('confirm -1, Undo +1, re-confirm -1', () => {
    const a = consume(tracked(10), 'A');
    expect(a.remaining).toBe(9);
    const b = restore(a, 'A');
    expect(b.remaining).toBe(10);
    expect(consume(b, 'A').remaining).toBe(9);
  });

  it('at 0 a confirm changes nothing and Undo gives nothing back', () => {
    const zero = tracked(0);
    expect(consume(zero, 'A')).toBe(zero);
    expect(restore(consume(zero, 'A'), 'A').remaining).toBe(0);
  });

  it('clamp case: 1 -> A 0 -> B 0 -> undo A 1 -> undo B still 1', () => {
    const afterB = consume(consume(tracked(1), 'A'), 'B');
    expect(afterB.remaining).toBe(0);
    const undoA = restore(afterB, 'A');
    expect(undoA.remaining).toBe(1);
    expect(restore(undoA, 'B').remaining).toBe(1);
  });

  it('an Undo after a recount gives the unit back on top (D2 sign-off)', () => {
    expect(restore(recount(consume(tracked(5), 'A'), 60), 'A').remaining).toBe(61);
  });

  it('never mutates its input', () => {
    const start = Object.freeze({ ...tracked(3), takenByDose: Object.freeze({}) });
    const next = consume(start, 'A');
    expect(start.remaining).toBe(3);
    expect(start.takenByDose).toEqual({});
    restore(next, 'A');
    expect(next.remaining).toBe(2);
    expect(recount(EMPTY_LEDGER, 4)).toEqual({ remaining: 4, tracked: true, takenByDose: {} });
    expect(EMPTY_LEDGER.tracked).toBe(false);
  });
});

describe('sortSupply', () => {
  const item = (name: string, state: SupplyItem['state']): SupplyItem => ({
    medicationId: name, name, dosage: '1 mg', form: 'tablet', isAsNeeded: false, remaining: 1,
    thresholdDays: 3, dosesPerDay: 1, daysLeft: 1, state, lastCountedAt: null,
  });

  it('out, low, ok, as needed, not counted; by name within a group; input untouched', () => {
    const input = [item('Z', 'notCounted'), item('B', 'ok'), item('A', 'ok'), item('P', 'asNeeded'), item('L', 'low'), item('O', 'out')];
    const copy = [...input];
    expect(sortSupply(input).map((i) => i.name)).toEqual(['O', 'L', 'A', 'B', 'P', 'Z']);
    expect(input).toEqual(copy);
  });
});

describe('validateSupplyCount', () => {
  it.each([
    ['', 'Enter how many you have now.'],
    ['   ', 'Enter how many you have now.'],
    ['abc', 'Enter a whole number, like 60.'],
    ['2.5', 'Enter a whole number, like 60.'],
    ['-1', 'Enter a whole number, like 60.'],
    ['10000', 'Enter a number up to 9999.'],
  ])('%j → %s', (text, error) => {
    expect(validateSupplyCount(text)).toEqual({ error });
  });

  it.each([['0', 0], [' 60 ', 60], ['9999', 9999]])('%j → %s', (text, count) => {
    expect(validateSupplyCount(text)).toEqual({ count });
  });

  it('count and threshold guards', () => {
    expect([isValidCount(0), isValidCount(9999), isValidCount(2.5), isValidCount(-1), isValidCount(10000)]).toEqual([true, true, false, false, false]);
    expect([isValidThreshold(1), isValidThreshold(14), isValidThreshold(0), isValidThreshold(15), isValidThreshold(2.5)]).toEqual([true, true, false, false, false]);
  });
});

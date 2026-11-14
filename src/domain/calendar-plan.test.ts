import { fixed, medicine, NOW, TZ, version, windowSlot } from './calendar-fixtures';
import { hasScheduledTimes, planCalendar, type CalendarEventSpec } from './calendar-plan';

const PAST = '2026-10-01T00:00:00Z';
/** 13 Nov 2026, 00:00 in Manila. */
const TOMORROW = '2026-11-12T16:00:00Z';

const plan = (...medicines: Parameters<typeof medicine>[]) =>
  planCalendar({ medicines: medicines.map((args) => medicine(...args)), now: NOW, timeZone: TZ });

const byTime = (specs: CalendarEventSpec[]) =>
  Object.fromEntries(specs.map((s) => [s.startTime, s]));

describe('planCalendar (it-8 D2)', () => {
  it('daily: a dose already over today starts tomorrow; a later one starts today; no end', () => {
    const specs = byTime(plan(['m1', [version('v1', PAST, { type: 'daily', slots: [fixed('s1', '08:00'), fixed('s2', '21:00')] })]]));
    expect(specs['08:00']).toMatchObject({ startDay: '2026-11-13', intervalDays: 1, untilUtc: null, durationMinutes: 15 });
    expect(specs['21:00']).toMatchObject({ startDay: '2026-11-12', untilUtc: null });
  });

  it('an open morning window starts today and spans the window', () => {
    const [spec] = plan(['m1', [version('v1', PAST, { type: 'daily', slots: [windowSlot('w', 'morning')] })]]);
    expect(spec).toMatchObject({ startDay: '2026-11-12', startTime: '06:00', durationMinutes: 300 });
    expect(spec.description).toContain('Take any time from 6:00 am to 11:00 am.');
  });

  it('alternate days: first on-day on or after the first day, never before the start date', () => {
    const [started] = plan(['m1', [version('v1', PAST, { type: 'alternateDay', startDate: '2026-11-11', slots: [fixed('s', '08:00')] })]]);
    expect(started).toMatchObject({ startDay: '2026-11-13', intervalDays: 2 });
    const [later] = plan(['m1', [version('v1', PAST, { type: 'alternateDay', startDate: '2026-11-20', slots: [fixed('s', '08:00')] })]]);
    expect(later.startDay).toBe('2026-11-20');
    const [odd] = plan(['m1', [version('v1', PAST, { type: 'alternateDay', startDate: '2026-11-10', slots: [fixed('s', '08:00')] })]]);
    expect(odd.startDay).toBe('2026-11-14');
  });

  it('every 4 hours from 06:00: six daily events, the passed ones from tomorrow', () => {
    const specs = plan(['m1', [version('v1', PAST, { type: 'interval', intervalHours: 4, firstDoseTime: '06:00' })]]);
    expect(specs.map((s) => s.startTime)).toEqual(['02:00', '06:00', '10:00', '14:00', '18:00', '22:00']);
    expect(specs.map((s) => s.startDay)).toEqual(['2026-11-13', '2026-11-13', '2026-11-12', '2026-11-12', '2026-11-12', '2026-11-12']);
    expect(specs.every((s) => s.intervalDays === 1)).toBe(true);
    expect(specs[0].uid).toBe('medify-m1-v1-0200@medify-schedule');
  });

  it('reducing dose: past step left out, current one clipped, future one from its start', () => {
    const steps = [
      { id: 'p', dosage: '40 mg', startDate: '2026-11-01', endDate: '2026-11-07' },
      { id: 'c', dosage: '20 mg', startDate: '2026-11-08', endDate: '2026-11-15' },
      { id: 'f', dosage: '10 mg', startDate: '2026-11-16', endDate: '2026-11-22' },
    ];
    const specs = plan(['m1', [version('v1', PAST, { type: 'tapering', steps, slots: [fixed('s', '08:00')] })], { name: 'Prednisone' }]);
    expect(specs).toHaveLength(2);
    expect(specs[0]).toMatchObject({ startDay: '2026-11-13', summary: 'Prednisone 20 mg' });
    expect(specs[0].untilUtc?.toISOString()).toBe('2026-11-15T15:59:59.000Z');
    expect(specs[1]).toMatchObject({ startDay: '2026-11-16', summary: 'Prednisone 10 mg' });
    expect(specs[1].untilUtc?.toISOString()).toBe('2026-11-22T15:59:59.000Z');
    expect(specs[1].description).toContain('Reducing dose: 10 mg from 16 Nov to 22 Nov 2026.');
  });

  it('a change starting tomorrow: the old times end tonight and the new ones start tomorrow', () => {
    const specs = plan([
      'm1',
      [
        version('v1', PAST, { type: 'daily', slots: [fixed('s1', '08:00'), fixed('s2', '21:00')] }),
        version('v2', TOMORROW, { type: 'daily', slots: [fixed('s3', '09:00')] }),
      ],
    ]);
    // The 08:00 dose is over today and the old times end tonight, so it has no occurrence left.
    expect(specs.map((s) => `${s.startDay} ${s.startTime}`)).toEqual(['2026-11-12 21:00', '2026-11-13 09:00']);
    expect(specs[0].untilUtc?.toISOString()).toBe('2026-11-12T15:59:59.000Z');
    expect(specs[1].untilUtc).toBeNull();
    expect(specs[1].uid).toContain('-v2-');
  });

  it('a version that started today at 09:00 puts the 08:00 dose from tomorrow (D3a)', () => {
    const [spec] = plan(['m1', [version('v1', '2026-11-12T01:00:00Z', { type: 'daily', slots: [fixed('s', '08:00')] })]]);
    expect(spec.startDay).toBe('2026-11-13');
  });

  it('leaves out stopped and as-needed medicines', () => {
    const daily = { type: 'daily' as const, slots: [fixed('s', '21:00')] };
    expect(plan(['m1', [version('v1', PAST, daily)], { stoppedAt: '2026-11-11T00:00:00Z' }])).toEqual([]);
    expect(plan(['m1', [version('v1', PAST, { type: 'asNeeded' })]])).toEqual([]);
    const specs = plan(['m1', [version('v1', PAST, { type: 'asNeeded' }), version('v2', '2026-11-13T16:00:00Z', daily)]]);
    expect(specs).toHaveLength(1);
    expect(specs[0]).toMatchObject({ startDay: '2026-11-14', untilUtc: null });
  });

  it('hasScheduledTimes: only a medicine still taken with set times now or later', () => {
    const daily = { type: 'daily' as const, slots: [fixed('s', '21:00')] };
    expect(hasScheduledTimes(medicine('a', [version('v1', PAST, daily)]), NOW)).toBe(true);
    expect(hasScheduledTimes(medicine('a', [version('v1', PAST, daily)], { stoppedAt: PAST }), NOW)).toBe(false);
    expect(hasScheduledTimes(medicine('a', [version('v1', PAST, { type: 'asNeeded' })]), NOW)).toBe(false);
    expect(hasScheduledTimes(medicine('a', [version('v0', PAST, daily), version('v1', '2026-11-01T00:00:00Z', { type: 'asNeeded' })]), NOW)).toBe(false);
    expect(hasScheduledTimes(medicine('a', [version('v1', PAST, { type: 'asNeeded' }), version('v2', TOMORROW, daily)]), NOW)).toBe(true);
  });

  it('uses the slot meal relation first, then the medicine one', () => {
    const slots = [fixed('s1', '21:00', { mealRelation: 'beforeMeal' }), fixed('s2', '22:00')];
    const specs = byTime(plan(['m1', [version('v1', PAST, { type: 'daily', slots })], { mealRelation: 'afterMeal' }]));
    expect(specs['21:00'].description).toContain('Take before a meal.');
    expect(specs['22:00'].description).toContain('Take after a meal.');
  });

  it('UIDs are stable, unique, safe and carry the version id', () => {
    const meds: Parameters<typeof medicine>[] = [
      ['m 1/x', [version('v.1', PAST, { type: 'daily', slots: [fixed('s1', '08:00'), fixed('s2', '21:00')] })]],
      ['m2', [version('v1', PAST, { type: 'interval', intervalHours: 6, firstDoseTime: '06:00' })]],
    ];
    const first = plan(...meds).map((s) => s.uid);
    expect(plan(...meds).map((s) => s.uid)).toEqual(first);
    expect(new Set(first).size).toBe(first.length);
    first.forEach((uid) => expect(uid).toMatch(/^[A-Za-z0-9@.-]+$/));
    expect(first[0]).toBe('medify-m1x-v1-s1@medify-schedule');
  });
});

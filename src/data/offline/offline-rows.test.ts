import { applyQueue, deriveCardState, guardIntervalMs } from './offline-rows';
import { at, MIN, queued, rawRow, T0 } from './offline-test-helpers';

const A = 'aaaaaaaa-0000-4000-8000-000000000001';
const B = 'aaaaaaaa-0000-4000-8000-000000000002';
const OTHER_MED = '99999999-9999-4999-8999-999999999999';

describe('deriveCardState (the view rules at the phone clock)', () => {
  const row = rawRow(A);
  it.each([
    [-61, 'notYetOpen'],
    [-60, 'due'],
    [29, 'due'],
    [30, 'notConfirmed'],
  ])('a pending dose at %i min is %s', (minutes, state) => {
    expect(deriveCardState(row, T0 + minutes * MIN, null)).toBe(state);
  });

  it('a running guard blocks a due dose, an ended one does not', () => {
    expect(deriveCardState(row, T0, { loggedAt: T0 - 10 * MIN, until: T0 + MIN })).toBe('guardBlocked');
    expect(deriveCardState(row, T0, { loggedAt: T0 - 10 * MIN, until: T0 })).toBe('due');
  });

  it('confirmed states follow the own guard and the late flag', () => {
    const confirmed = rawRow(A, 0, { status: 'confirmed', confirmed_at: at(0), own_guard_until: at(60) });
    expect(deriveCardState(confirmed, T0 + 59 * MIN, null)).toBe('loggedRecently');
    expect(deriveCardState(confirmed, T0 + 60 * MIN, null)).toBe('confirmed');
    expect(deriveCardState({ ...confirmed, confirmed_late: true }, T0, null)).toBe('confirmedLate');
  });

  it('skipped, missed and an unknown status', () => {
    expect(deriveCardState(rawRow(A, 0, { status: 'skipped' }), T0, null)).toBe('skipped');
    expect(deriveCardState(rawRow(A, 0, { status: 'missed' }), T0, null)).toBe('notConfirmed');
    expect(deriveCardState(rawRow(A, 0, { status: 'odd' }), T0, null)).toBeNull();
    expect(deriveCardState(rawRow(A, 0, { opens_at: null }), T0, null)).toBeNull();
  });

  it('a withdrawn dose stays due until the late deadline, guarded if a guard runs', () => {
    const withdrawn = rawRow(A, 0, { withdrawn_at: at(5) });
    expect(deriveCardState(withdrawn, T0 + 40 * MIN, null)).toBe('due');
    expect(deriveCardState(withdrawn, T0 + 40 * MIN, { loggedAt: T0, until: T0 + 50 * MIN })).toBe('guardBlocked');
    expect(deriveCardState(withdrawn, T0 + 12 * 60 * MIN, null)).toBe('notConfirmed');
  });
});

describe('guardIntervalMs', () => {
  it('is half the gap to the next dose of the medicine, capped at 120 minutes', () => {
    const a = rawRow(A, 0);
    expect(guardIntervalMs(a, [a, rawRow(B, 120)])).toBe(60 * MIN);
    expect(guardIntervalMs(a, [a, rawRow(B, 600)])).toBe(120 * MIN);
    expect(guardIntervalMs(a, [a, rawRow(B, 60, { medication_id: OTHER_MED })])).toBe(120 * MIN);
    expect(guardIntervalMs(rawRow(A, 0, { scheduled_for: null }), [])).toBe(120 * MIN);
  });
});

describe('applyQueue', () => {
  const a = rawRow(A, 0, { card_state: 'due' });
  const b = rawRow(B, 120, { card_state: 'notYetOpen' });
  const other = rawRow('cccccccc-0000-4000-8000-000000000003', 0, { medication_id: OTHER_MED, card_state: 'due' });

  it('a queued confirm shows as logged, with a guard over the next dose of the medicine', () => {
    const [ra, rb, ro] = applyQueue([a, b, other], [queued(A, 5)], T0 + 10 * MIN, { deriveAll: false });
    expect(ra).toMatchObject({ status: 'confirmed', confirmed_at: at(5), confirmed_late: false, card_state: 'loggedRecently' });
    expect(ra.own_guard_until).toBe(at(65));
    expect(rb).toMatchObject({ card_state: 'notYetOpen' });
    // Online, a medicine without queued actions keeps the server's answer.
    expect(ro).toBe(other);
  });

  it('the guard of a queued confirm blocks the next dose once it is open', () => {
    const rows = applyQueue([a, b], [queued(A, 50)], T0 + 65 * MIN, { deriveAll: false });
    expect(rows[1]).toMatchObject({ card_state: 'guardBlocked', blocked_by_logged_at: at(50), blocking_guard_until: at(110) });
  });

  it('a queued confirm after grace is laid over as late', () => {
    const [ra] = applyQueue([a], [queued(A, 40)], T0 + 41 * MIN, { deriveAll: true });
    expect(ra).toMatchObject({ confirmed_late: true, card_state: 'confirmedLate' });
  });

  it('a queued skip shows as skipped', () => {
    const [ra] = applyQueue([a], [queued(A, 5, { action: 'skip' })], T0 + 6 * MIN, { deriveAll: false });
    expect(ra).toMatchObject({ status: 'skipped', skipped_at: at(5), card_state: 'skipped' });
  });

  it('never overrides a dose the server already resolved', () => {
    const done = rawRow(A, 0, { status: 'confirmed', confirmed_at: at(2), own_guard_until: at(62), card_state: 'loggedRecently' });
    const rows = applyQueue([done], [queued(A, 5, { action: 'skip' })], T0 + 6 * MIN, { deriveAll: false });
    expect(rows[0]).toBe(done);
  });

  it('offline, every row is worked out at the phone clock and no companion claim is made', () => {
    const late = rawRow(A, 0, { card_state: 'due', companion_will_hear_late: true });
    const rows = applyQueue([late, other], [], T0 + 31 * MIN, { deriveAll: true });
    expect(rows.map((r) => r.card_state)).toEqual(['notConfirmed', 'notConfirmed']);
    expect(rows[0].companion_will_hear_late).toBe(false);
  });

  it('offline, the saved guard from a confirmation not on the list still blocks until it ends', () => {
    const saved = rawRow(A, 0, { card_state: 'guardBlocked', blocked_by_logged_at: at(-30), blocking_guard_until: at(10) });
    expect(applyQueue([saved], [], T0 + 5 * MIN, { deriveAll: true })[0]).toMatchObject({ card_state: 'guardBlocked' });
    expect(applyQueue([saved], [], T0 + 10 * MIN, { deriveAll: true })[0]).toMatchObject({
      card_state: 'due',
      blocking_guard_until: null,
    });
  });

  it('a not-confirmed dose under a guard gets late_opens_at', () => {
    const missed = rawRow(A, 0, { status: 'missed' });
    const confirmed = rawRow(B, 60, { status: 'confirmed', confirmed_at: at(40), own_guard_until: at(100) });
    const [rm] = applyQueue([missed, confirmed], [], T0 + 50 * MIN, { deriveAll: true });
    expect(rm).toMatchObject({ card_state: 'notConfirmed', late_opens_at: at(100) });
  });

  it('never mutates its input', () => {
    const rows = [a, b];
    const copy = JSON.stringify(rows);
    applyQueue(rows, [queued(A, 5)], T0 + 6 * MIN, { deriveAll: true });
    expect(JSON.stringify(rows)).toBe(copy);
  });
});

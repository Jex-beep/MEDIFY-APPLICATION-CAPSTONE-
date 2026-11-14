import { doseViewFromRow } from './dose-row-mapper';
import { doseRow, DOSE_ID, iso, MED_ID } from './test-helpers';

describe('doseViewFromRow (plan D10)', () => {
  it('maps a due clock dose', () => {
    const view = doseViewFromRow(doseRow());
    expect(view).toMatchObject({
      id: DOSE_ID,
      state: 'due',
      period: 'morning',
      mealRelation: 'beforeMeal',
      schedule: { id: DOSE_ID, medicationId: MED_ID, timing: { kind: 'fixed', time: '08:00' } },
      medication: { name: 'Metformin', dosage: '500 mg', form: 'tablet', isActive: true, regimenType: 'daily' },
    });
    expect(view?.scheduledAt.toISOString()).toBe(iso(8));
    expect(view?.lateDeadline).toBeUndefined();
    expect(view?.companionNotifiedAt).toBeUndefined();
  });

  it.each(['notYetOpen', 'due', 'guardBlocked', 'loggedRecently', 'confirmed', 'skipped', 'notConfirmed', 'confirmedLate'])(
    'accepts card_state %s',
    (state) => {
      expect(doseViewFromRow(doseRow({ card_state: state }))?.state).toBe(state);
    },
  );

  it('maps window doses and the night periods', () => {
    const window = doseViewFromRow(
      doseRow({ schedule_kind: 'window', window_name: 'afternoon', scheduled_for: iso(11), window_ends_at: iso(17) }),
    );
    expect(window?.schedule.timing).toEqual({ kind: 'window', window: 'afternoon' });
    expect(window?.period).toBe('afternoon');
    expect(doseViewFromRow(doseRow({ scheduled_for: iso(2) }))?.period).toBe('morning');
    expect(doseViewFromRow(doseRow({ scheduled_for: iso(22, 30) }))?.period).toBe('evening');
  });

  it('passes a reducing-dose step dosage through, and stopped / interval details', () => {
    const view = doseViewFromRow(
      doseRow({ dosage: '20 mg', regimen_type: 'interval', interval_hours: 8, stopped_at: iso(6), form: null }),
    );
    expect(view?.medication).toMatchObject({ dosage: '20 mg', regimenType: 'interval', intervalHours: 8, isActive: false, form: '' });
  });

  it('sets companionNotifiedAt only when an alert was dispatched, and the late fields', () => {
    const plain = doseViewFromRow(doseRow({ card_state: 'notConfirmed' }));
    expect(plain?.companionNotifiedAt).toBeUndefined();
    expect(plain?.lateDeadline?.toISOString()).toBe(iso(0, 0, 1));
    const told = doseViewFromRow(
      doseRow({ card_state: 'notConfirmed', companion_notified_at: iso(8, 16), late_opens_at: iso(9) }),
    );
    expect(told?.companionNotifiedAt?.toISOString()).toBe(iso(8, 16));
    expect(told?.lateOpensAt?.toISOString()).toBe(iso(9));
  });

  it('maps logged, guard and blocked times', () => {
    const logged = doseViewFromRow(
      doseRow({ card_state: 'loggedRecently', confirmed_at: iso(8, 3), own_guard_until: iso(10, 3) }),
    );
    expect(logged?.loggedAt?.toISOString()).toBe(iso(8, 3));
    expect(logged?.guardEndsAt?.toISOString()).toBe(iso(10, 3));
    const blocked = doseViewFromRow(
      doseRow({ card_state: 'guardBlocked', blocked_by_logged_at: iso(7, 5), blocking_guard_until: iso(8, 30) }),
    );
    expect(blocked?.blockedByLoggedAt?.toISOString()).toBe(iso(7, 5));
    expect(blocked?.guardEndsAt?.toISOString()).toBe(iso(8, 30));
    const skipped = doseViewFromRow(doseRow({ card_state: 'skipped', skipped_at: iso(7, 40) }));
    expect(skipped?.loggedAt?.toISOString()).toBe(iso(7, 40));
    // Not blocked: the blocking guard is not this card's guard.
    expect(doseViewFromRow(doseRow({ blocking_guard_until: iso(9) }))?.guardEndsAt).toBeUndefined();
  });

  it.each([
    ['an unknown state', { card_state: 'maybe' }],
    ['a missing id', { id: undefined }],
    ['a bad date', { scheduled_for: 'yesterday' }],
    ['a bad optional date', { confirmed_at: 'soon' }],
    ['an unknown priority', { priority: 'urgent' }],
    ['an unknown meal', { meal_requirement: 'with_tea' }],
    ['an unknown window', { schedule_kind: 'window', window_name: 'night' }],
    ['an unknown kind', { schedule_kind: 'sometimes' }],
    ['an unknown regimen', { regimen_type: 'weekly' }],
  ])('returns null for %s', (_label, overrides) => {
    expect(doseViewFromRow(doseRow(overrides))).toBeNull();
  });

  it('returns null for something that is not a row', () => {
    expect(doseViewFromRow(null)).toBeNull();
    expect(doseViewFromRow([doseRow()])).toBeNull();
  });

  it('a dose of a medicine now flagged as-needed maps as an ordinary scheduled dose (it-9 D8)', () => {
    // A switch to as-needed that starts tomorrow flags the medicine at once; today's remaining
    // doses are still scheduled doses and must stay on Today.
    const view = doseViewFromRow(doseRow({ is_as_needed: true, regimen_type: 'daily' }));
    expect(view?.medication.isAsNeeded).toBe(false);
    expect(view?.medication.regimenType).toBe('daily');
    expect(view?.state).toBe(doseViewFromRow(doseRow())?.state);
  });

  it('still rejects a row whose is_as_needed is not a boolean', () => {
    expect(doseViewFromRow(doseRow({ is_as_needed: 'no' }))).toBeNull();
    expect(doseViewFromRow(doseRow({ is_as_needed: undefined }))).toBeNull();
  });

  it('claims a late notice only on an explicit true (it-4 D12)', () => {
    const late = { card_state: 'notConfirmed', status: 'missed' };
    expect(doseViewFromRow(doseRow({ ...late, companion_will_hear_late: true }))?.companionWillHearLate).toBe(true);
    expect(doseViewFromRow(doseRow({ ...late, companion_will_hear_late: false }))?.companionWillHearLate).toBeUndefined();
    expect(doseViewFromRow(doseRow({ ...late, companion_will_hear_late: 'yes' }))?.companionWillHearLate).toBeUndefined();
  });
});

import { companionDoseFromRow, companionMedicineFromRow } from './companion-row-mapper';
import { companionDoseRow, companionMedicineRow, fakeCompanionGateway, fakeHub, iso, ok, PAIRING_ID } from './test-helpers';
import { SupabaseCompanionRepository } from './supabase-companion-repository';

describe('companionMedicineFromRow', () => {
  it.each([
    ['daily', { type: 'daily', slots: [{ id: 's', timing: { kind: 'fixed', time: '08:00' } }] }],
    ['alternateDay', { type: 'alternateDay', startDate: '2026-09-16', slots: [{ id: 's', timing: { kind: 'window', window: 'morning' } }] }],
    [
      'tapering',
      {
        type: 'tapering',
        slots: [{ id: 's', timing: { kind: 'fixed', time: '08:00' } }],
        steps: [{ id: 't', dosage: '20 mg', startDate: '2026-09-16', endDate: '2026-09-20' }],
      },
    ],
    ['interval', { type: 'interval', intervalHours: 8, firstDoseTime: '06:00' }],
    ['asNeeded', { type: 'asNeeded' }],
  ])('parses a %s regimen', (type, regimen) => {
    expect(companionMedicineFromRow(companionMedicineRow({ regimen }))?.regimen.type).toBe(type);
  });

  it('maps the FR-25 fields only', () => {
    expect(companionMedicineFromRow(companionMedicineRow({ form: null }))).toEqual({
      id: expect.any(String),
      name: 'Metformin',
      dosage: '500 mg',
      form: '',
      priority: 'high',
      regimen: { type: 'daily', slots: [{ id: 'e1', timing: { kind: 'fixed', time: '08:00' } }] },
    });
  });

  it.each([{ regimen: { type: 'weekly' } }, { priority: 'urgent' }, { name: '' }, { form: 3 }])(
    'returns null for a bad row %j',
    (over) => {
      expect(companionMedicineFromRow(companionMedicineRow(over))).toBeNull();
    },
  );
});

describe('companionDoseFromRow', () => {
  it.each([
    ['confirmed', 'taken', iso(8, 4)],
    ['loggedRecently', 'taken', iso(8, 4)],
    ['confirmedLate', 'takenLate', iso(8, 4)],
    ['skipped', 'skipped', iso(8, 1)],
    ['notConfirmed', 'notConfirmed', null],
    ['notYetOpen', 'notYetOpen', iso(7)],
    ['due', 'due', null],
    ['guardBlocked', 'due', null],
  ])('maps %s to %s with its time', (cardState, state, at) => {
    const dose = companionDoseFromRow(companionDoseRow({ card_state: cardState, skipped_at: iso(8, 1) }));
    expect(dose?.state).toBe(state);
    expect(dose?.at).toEqual(at ? new Date(at) : null);
  });

  it('maps a window dose', () => {
    const dose = companionDoseFromRow(companionDoseRow({ schedule_kind: 'window', window_name: 'evening' }));
    expect(dose?.timing).toEqual({ kind: 'window', window: 'evening' });
  });

  it.each([{ card_state: 'gone' }, { scheduled_for: 'x' }, { confirmed_at: 'x' }, { schedule_kind: 'weekly' }])(
    'returns null for a bad row %j',
    (over) => {
      expect(companionDoseFromRow(companionDoseRow(over))).toBeNull();
    },
  );

  it('the repository refuses a list with any bad row (no partial view)', async () => {
    const gateway = fakeCompanionGateway({ day: jest.fn(async () => ok([companionDoseRow(), companionDoseRow({ card_state: '?' })])) });
    const repo = new SupabaseCompanionRepository(gateway, fakeHub());
    await expect(repo.viewPerson(PAIRING_ID, new Date(2026, 8, 16))).rejects.toThrow();
  });
});

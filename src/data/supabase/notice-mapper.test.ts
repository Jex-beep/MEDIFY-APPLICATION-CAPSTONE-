import { noticeFromRow } from './notice-mapper';
import { iso } from './test-helpers';

const NOW = new Date(2026, 8, 16, 21);
const DOSE_PAYLOAD = {
  primary_name: 'Rosa',
  medication_name: 'Metformin',
  dosage: '500 mg',
  scheduled_for: iso(20),
  schedule_kind: 'clock',
  window_name: null,
};

function row(kind: string, payload: Record<string, unknown>, over: Record<string, unknown> = {}) {
  return { id: 'n1', kind, pairing_id: 'p1', payload, created_at: iso(20, 15), read_at: null, ...over };
}

describe('noticeFromRow (it-4 D13)', () => {
  it('maps a not-confirmed alert, snake to camel', () => {
    expect(noticeFromRow(row('dose_not_confirmed', { ...DOSE_PAYLOAD, stage: 2, unverified: true }), 'f', NOW)).toEqual({
      id: 'n1',
      kind: 'doseNotConfirmed',
      createdAt: new Date(iso(20, 15)),
      readAt: null,
      pairingId: 'p1',
      primaryName: 'Rosa',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: new Date(iso(20)),
      timing: { kind: 'fixed', time: '20:00' },
      stage: 2,
      isUnverified: true,
    });
  });

  it('maps a late confirmation and a window time', () => {
    const late = noticeFromRow(
      row('dose_confirmed_late', { ...DOSE_PAYLOAD, schedule_kind: 'window', window_name: 'evening', confirmed_at: iso(20, 40) }),
      'f',
      NOW,
    );
    expect(late).toMatchObject({ kind: 'doseConfirmedLate', timing: { kind: 'window', window: 'evening' }, confirmedAt: new Date(iso(20, 40)) });
    expect(late).not.toHaveProperty('receivedOfflineAt');
  });

  it('keeps when an offline confirmation reached Medify (it-11 D5)', () => {
    const payload = { ...DOSE_PAYLOAD, confirmed_at: iso(20, 5), received_at: iso(21, 30) };
    expect(noticeFromRow(row('dose_confirmed_late', { ...payload, recorded_offline: true }), 'f', NOW)).toMatchObject({
      confirmedAt: new Date(iso(20, 5)),
      receivedOfflineAt: new Date(iso(21, 30)),
    });
    expect(noticeFromRow(row('dose_confirmed_late', { ...payload, recorded_offline: false }), 'f', NOW)).not.toHaveProperty(
      'receivedOfflineAt',
    );
  });

  it.each([
    ['deactivated', 'deactivated'],
    ['deletion_requested', 'deletionRequested'],
    ['admin_deactivated', 'adminDeactivated'],
  ])('maps a suspension for %s', (reason, want) => {
    expect(noticeFromRow(row('primary_suspended', { primary_name: 'Ana', reason }), 'f', NOW)).toMatchObject({
      kind: 'primarySuspended',
      primaryName: 'Ana',
      reason: want,
    });
  });

  it.each([
    ['primary_resumed', { primary_name: 'Ana' }, 'primaryResumed'],
    ['companion_suspended', { companion_name: 'Miguel' }, 'companionSuspended'],
    ['companion_resumed', { companion_name: 'Miguel' }, 'companionResumed'],
    ['companion_left', { companion_name: 'Miguel' }, 'companionLeft'],
  ])('maps %s', (kind, payload, want) => {
    expect(noticeFromRow(row(kind, payload, { read_at: iso(21) }), 'f', NOW)).toMatchObject({ kind: want, readAt: new Date(iso(21)) });
  });

  it.each([
    ['an unknown kind', row('dose_party', DOSE_PAYLOAD)],
    ['a missing field', row('dose_not_confirmed', { ...DOSE_PAYLOAD, stage: 1 })],
    ['a bad stage', row('dose_not_confirmed', { ...DOSE_PAYLOAD, stage: 3, unverified: false })],
    ['an unknown reason', row('primary_suspended', { primary_name: 'Ana', reason: 'bored' })],
    ['a missing name', row('companion_left', {})],
    ['a deleted primary with no name', row('primary_deleted', { primary_name: '' }, { pairing_id: null })],
    ['a deleted companion with no name', row('companion_deleted', {}, { pairing_id: null })],
    ['a missing confirmed_at', row('dose_confirmed_late', DOSE_PAYLOAD)],
    ['a missing payload', row('primary_resumed', 'x' as unknown as Record<string, unknown>)],
  ])('keeps %s as unreadable (never dropped)', (_label, value) => {
    expect(noticeFromRow(value, 'f', NOW)).toEqual({ id: 'n1', kind: 'unreadable', createdAt: new Date(iso(20, 15)), readAt: null, pairingId: null });
  });

  it('maps the two deleted-account notices, which have no pairing (it-7 D7, C49)', () => {
    expect(noticeFromRow(row('primary_deleted', { primary_name: 'Dante Cruz' }, { pairing_id: null }), 'f', NOW)).toEqual({
      id: 'n1',
      kind: 'primaryDeleted',
      primaryName: 'Dante Cruz',
      createdAt: new Date(iso(20, 15)),
      readAt: null,
      pairingId: null,
    });
    expect(noticeFromRow(row('companion_deleted', { companion_name: 'Miguel' }, { pairing_id: null }), 'f', NOW)).toMatchObject({
      kind: 'companionDeleted',
      companionName: 'Miguel',
      pairingId: null,
    });
  });

  it('keeps even a broken row, with a fallback id and time', () => {
    expect(noticeFromRow(null, 'unreadable-3', NOW)).toEqual({
      id: 'unreadable-3',
      kind: 'unreadable',
      createdAt: NOW,
      readAt: null,
      pairingId: null,
    });
  });
});

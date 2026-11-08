import type { Regimen } from '@/data/types';
import { at, fixed, medicine, version, windowSlot } from '@/data/mock/test-helpers';

import { isRegimenChanged } from './medicine-change';
import {
  draftFromMedicine,
  emptyDraft,
  inputFromDraft,
  intervalPreview,
  joinList,
  previewDays,
  taperRanges,
} from './medicine-draft';

const now = at(10);

function roundTrip(regimen: Regimen): Regimen {
  return inputFromDraft(draftFromMedicine(medicine({ regimen }), now)).regimen;
}

const ROUND_TRIPS: [string, Regimen][] = [
  ['daily', { type: 'daily', slots: [fixed('a', '08:00'), fixed('b', '21:00')] }],
  [
    'daily window',
    { type: 'daily', slots: [windowSlot('a', 'morning'), windowSlot('b', 'evening')] },
  ],
  ['alternate', { type: 'alternateDay', startDate: '2026-09-16', slots: [fixed('a', '08:00')] }],
  [
    'tapering',
    {
      type: 'tapering',
      steps: [
        { id: '1', dosage: '40 mg', startDate: '2026-10-01', endDate: '2026-10-07' },
        { id: '2', dosage: '20 mg', startDate: '2026-10-08', endDate: '2026-10-14' },
      ],
      slots: [fixed('a', '08:00')],
    },
  ],
  ['interval', { type: 'interval', intervalHours: 6, firstDoseTime: '06:00' }],
  ['as needed', { type: 'asNeeded' }],
];

describe('medicine draft', () => {
  it('starts empty with one 8:00 am time and medium priority', () => {
    const draft = emptyDraft(now);
    expect(draft.frequency).toBe('daily');
    expect(draft.timingKind).toBe('fixed');
    expect(draft.times.map((t) => t.text)).toEqual(['8:00 am']);
    expect(draft.priority).toBe('medium');
    expect(draft.mealRelation).toBeNull();
    expect(inputFromDraft(draft).mealRelation).toBe('none');
  });

  it.each(ROUND_TRIPS)('round-trips a %s regimen', (_name, regimen) => {
    expect(isRegimenChanged(roundTrip(regimen), regimen)).toBe(false);
  });

  it('starts an edit from the pending version', () => {
    const med = medicine({
      versions: [
        version('v1', { type: 'daily', slots: [fixed('a', '08:00')] }),
        version('v2', { type: 'daily', slots: [fixed('b', '09:00')] }, at(0, 0, 1), 'low'),
      ],
    });
    const draft = draftFromMedicine(med, now);
    expect(draft.times.map((t) => t.text)).toEqual(['9:00 am']);
    expect(draft.priority).toBe('low');
  });

  it('stores as-needed medicines with medium priority', () => {
    const draft = { ...emptyDraft(now), isAsNeeded: true, priority: 'high' as const };
    expect(inputFromDraft(draft).priority).toBe('medium');
  });

  it('derives contiguous taper ranges', () => {
    expect(taperRanges('2026-10-01', [{ days: '7' }, { days: '7' }, { days: '7' }])).toEqual([
      { startDate: '2026-10-01', endDate: '2026-10-07' },
      { startDate: '2026-10-08', endDate: '2026-10-14' },
      { startDate: '2026-10-15', endDate: '2026-10-21' },
    ]);
    expect(taperRanges('2026-10-01', [{ days: 'x' }, { days: '7' }])).toEqual([null, null]);
  });

  it('previews alternate days and interval times', () => {
    expect(previewDays('2026-09-16', now)).toEqual([at(0), at(0, 0, 2), at(0, 0, 4)]);
    expect(previewDays('2026-09-15', now)).toEqual([at(0, 0, 1), at(0, 0, 3), at(0, 0, 5)]);
    expect(previewDays('2026-09-20', now)[0]).toEqual(at(0, 0, 4));
    expect(intervalPreview(8, '6am')).toBe(
      'Your doses each day: 6:00 am, 2:00 pm and 10:00 pm.',
    );
    expect(intervalPreview(8, 'nope')).toBeNull();
    expect(joinList(['a'])).toBe('a');
  });
});

import type { Regimen } from '@/data/types';
import { at, fixed, medicine, version, windowSlot } from '@/data/mock/test-helpers';

import { firstDoseText, medicineSummary, priorityLabel } from './medicine-summary';

const now = at(10);
/** Puts the non-breaking space before am/pm, as the formatters do. */
const nb = (s: string) => s.replace(/ (am|pm)/g, ' $1');

const steps = [
  { id: '1', dosage: '40 mg', startDate: '2026-09-08', endDate: '2026-09-14' },
  { id: '2', dosage: '20 mg', startDate: '2026-09-15', endDate: '2026-09-21' },
];
const later = { ...steps[0], startDate: '2026-10-01', endDate: '2026-10-07' };

const CASES: [Regimen, string][] = [
  [
    { type: 'daily', slots: [fixed('b', '21:00'), fixed('a', '08:00')] },
    nb('Every day at 8:00 am and 9:00 pm'),
  ],
  [
    { type: 'daily', slots: [windowSlot('e', 'evening'), windowSlot('m', 'morning')] },
    'Every day in the morning and evening',
  ],
  [
    { type: 'alternateDay', startDate: '2026-10-01', slots: [fixed('a', '08:00')] },
    nb('Every other day at 8:00 am, starting 1 Oct 2026'),
  ],
  [{ type: 'tapering', steps, slots: [] }, 'Reducing dose, now 20 mg until 21 Sep 2026'],
  [{ type: 'tapering', steps: [later], slots: [] }, 'Reducing dose, starts 1 Oct 2026'],
  [{ type: 'tapering', steps: [steps[0]], slots: [] }, 'Reducing dose, finished 14 Sep 2026'],
  [{ type: 'tapering', steps: [], slots: [] }, 'Reducing dose'],
  [{ type: 'interval', intervalHours: 8, firstDoseTime: '06:00' }, nb('Every 8 hours from 6:00 am')],
  [{ type: 'asNeeded' }, 'Only when needed'],
];

describe('medicineSummary', () => {
  it.each(CASES)('describes %j', (regimen, expected) => {
    expect(medicineSummary(medicine({ regimen }), now)).toBe(expected);
  });

  it('notes a version that starts tomorrow', () => {
    const med = medicine({
      versions: [
        version('v1', { type: 'daily', slots: [fixed('a', '08:00')] }),
        version('v2', { type: 'daily', slots: [fixed('b', '09:00')] }, at(0, 0, 1)),
      ],
    });
    expect(medicineSummary(med, now)).toBe(nb('Every day at 8:00 am (new times from tomorrow)'));
  });

  it('labels priorities', () => {
    expect(priorityLabel('high')).toBe('High priority');
    expect(priorityLabel('medium')).toBe('Medium priority');
    expect(priorityLabel('low')).toBe('Low priority');
  });
});

describe('firstDoseText', () => {
  it('says today, tomorrow, or the date', () => {
    expect(firstDoseText(at(20), now)).toBe(nb('today at 8:00 pm'));
    expect(firstDoseText(at(8, 0, 1), now)).toBe(nb('tomorrow at 8:00 am'));
    expect(firstDoseText(at(8, 0, 15), now)).toBe(nb('on Thursday, 1 October at 8:00 am'));
    expect(firstDoseText(at(6), now)).toBe('today, now');
  });
});

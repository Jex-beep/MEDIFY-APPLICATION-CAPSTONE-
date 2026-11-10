import type { SupplyItem } from '@/data/supply-types';

import {
  bannerText,
  daysLeftText,
  refillSavedText,
  supplyBadgeLabel,
  thresholdLabel,
  thresholdOptionLabel,
  unitWord,
} from './supply-copy';

function item(overrides: Partial<SupplyItem> = {}): SupplyItem {
  return {
    medicationId: 'm1', name: 'Metformin', dosage: '500 mg', form: 'tablet', isAsNeeded: false,
    remaining: 4, thresholdDays: 3, dosesPerDay: 2, daysLeft: 2, state: 'low', lastCountedAt: null,
    ...overrides,
  };
}

describe('daysLeftText', () => {
  it.each<[number | null, string | null]>([
    [null, null],
    [0, 'Less than a day left'],
    [0.9, 'Less than a day left'],
    [1, 'About 1 day left'],
    [1.9, 'About 1 day left'],
    [2, 'About 2 days left'],
    [13.9, 'About 13 days left'],
    [14, 'About 2 weeks left'],
    [42, 'About 6 weeks left'],
  ])('%s → %s', (days, text) => {
    expect(daysLeftText(days)).toBe(text);
  });
});

describe('unitWord', () => {
  it.each([
    ['tablet', 1, 'tablet'],
    ['tablet', 60, 'tablets'],
    ['Capsule', 2, 'capsules'],
    ['Syrup', 5, 'doses'],
    ['', 1, 'dose'],
  ])('%s × %s → %s', (form, n, word) => {
    expect(unitWord(form, n)).toBe(word);
  });
});

describe('thresholdLabel', () => {
  it('reads as days before it runs out, with the default recommended', () => {
    expect(thresholdLabel(3)).toBe('3 days before it runs out');
    expect(thresholdLabel(1)).toBe('1 day before it runs out');
    expect(thresholdOptionLabel(3)).toBe('3 days before it runs out (recommended)');
    expect(thresholdOptionLabel(5)).toBe('5 days before it runs out');
  });
});

describe('refillSavedText (156)', () => {
  it('a refill', () => {
    expect(refillSavedText(item({ remaining: 60, daysLeft: 30, state: 'ok' }), false)).toEqual({
      title: 'Refill saved',
      body: 'You now have 60 tablets of Metformin. About 30 days left.',
    });
  });

  it('the first count', () => {
    expect(refillSavedText(item({ remaining: 1, daysLeft: 0.5 }), true)).toEqual({
      title: 'Supply saved',
      body: 'You now have 1 tablet of Metformin. Less than a day left.',
    });
  });

  it('as needed has no estimate', () => {
    const text = refillSavedText(item({ name: 'Paracetamol', isAsNeeded: true, remaining: 20, daysLeft: null, dosesPerDay: null, state: 'asNeeded' }), false);
    expect(text.body).toBe('You now have 20 tablets of Paracetamol.');
  });
});

describe('bannerText (D7)', () => {
  it('none low → null', () => {
    expect(bannerText([item({ state: 'ok' }), item({ state: 'notCounted' })])).toBeNull();
  });

  it('one low', () => {
    expect(bannerText([item()])).toEqual({
      title: 'Metformin is running low',
      body: 'About 2 days left. Time to arrange a refill.',
      isAlert: false,
    });
  });

  it('one out', () => {
    expect(bannerText([item({ state: 'out', remaining: 0, daysLeft: 0 })])).toEqual({
      title: 'Metformin has run out',
      body: 'Time to arrange a refill.',
      isAlert: true,
    });
  });

  it('two', () => {
    expect(bannerText([item(), item({ name: 'Amlodipine', medicationId: 'm2' })])).toEqual({
      title: '2 medicines are running low',
      body: 'Metformin and Amlodipine. Time to arrange a refill.',
      isAlert: false,
    });
  });

  it('three named in full, four with "and 1 more"', () => {
    const names = ['A', 'B', 'C', 'D'];
    expect(bannerText(names.slice(0, 3).map((name) => item({ name })))?.body).toBe('A, B and C. Time to arrange a refill.');
    expect(bannerText(names.map((name) => item({ name })))?.body).toBe('A, B, C and 1 more. Time to arrange a refill.');
  });

  it('low without an estimate still asks for a refill; badge label', () => {
    expect(bannerText([item({ daysLeft: null })])?.body).toBe('Time to arrange a refill.');
    expect(supplyBadgeLabel(1)).toBe('Supply, 1 need a refill');
  });
});

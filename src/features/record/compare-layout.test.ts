import { compareLayout, periodLabel, periodSpoken } from './compare-layout';

const WEEK = { from: '2026-09-14', to: '2026-09-20' };
const MONTH = { from: '2026-08-01', to: '2026-08-31' };

describe('compareLayout (it-19 D10)', () => {
  it('is wide from 560, phone from 340, stacked below', () => {
    expect(compareLayout(900)).toBe('wide');
    expect(compareLayout(560)).toBe('wide');
    expect(compareLayout(559)).toBe('phone');
    expect(compareLayout(340)).toBe('phone');
    expect(compareLayout(339)).toBe('stacked');
    expect(compareLayout(0)).toBe('stacked');
  });
});

describe('periodLabel', () => {
  it('shortens weeks on phones and adds the year when wide', () => {
    expect(periodLabel('weeks', WEEK, 'phone')).toBe('14 – 20 Sep');
    expect(periodLabel('weeks', WEEK, 'stacked')).toBe('14 – 20 Sep');
    expect(periodLabel('weeks', WEEK, 'wide')).toBe('14 – 20 Sep 2026');
  });

  it('uses the short month everywhere', () => {
    expect(periodLabel('months', MONTH, 'wide')).toBe('Aug 2026');
    expect(periodLabel('months', MONTH, 'phone')).toBe('Aug 2026');
  });

  it('speaks the full name', () => {
    expect(periodSpoken(MONTH)).toBe('August 2026');
    expect(periodSpoken(WEEK)).toBe('14 – 20 September 2026');
  });
});

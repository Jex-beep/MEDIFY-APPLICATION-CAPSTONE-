import {
  clockText,
  countChange,
  DIRECTION_TEXT,
  historyLine,
  medicineTitle,
  missedHeader,
  missedLine,
  OUTCOME_LABELS,
  OUTCOME_TONES,
  HISTORY_OUTCOME_LABELS,
  HISTORY_OUTCOME_TONES,
  outcomeBarLabel,
  outcomeLines,
  percentChange,
  percentText,
  previewLine,
  summarySentence,
  trendText,
  withdrawnLine,
} from './record-copy';
import { historyRow } from './test-helpers';

/** Times use a non-breaking space before am / pm. */
const NBSP = String.fromCharCode(0xa0);
const t = (s: string) => s.replace(/ (am|pm)(?![a-z])/g, NBSP + "$1");
const counts = (onTime: number, late: number, skipped: number, notConfirmed: number) => ({
  onTime,
  late,
  skipped,
  notConfirmed,
});

describe('chips and lines', () => {
  it('labels and tones; the text always carries the meaning', () => {
    expect(OUTCOME_LABELS).toEqual({
      onTime: 'Taken',
      late: 'Confirmed late',
      skipped: 'Skipped on purpose',
      notConfirmed: 'Not confirmed',
    });
    expect(OUTCOME_TONES).toEqual({ onTime: 'taken', late: 'late', skipped: 'neutral', notConfirmed: 'alert' });
  });

  it('only non-zero outcome lines, singular and plural', () => {
    expect(outcomeLines(counts(13, 1, 0, 1)).map((l) => l.text)).toEqual([
      'Taken: 13 doses',
      'Confirmed late: 1 dose',
      'Not confirmed: 1 dose',
    ]);
  });

  it('bar label', () => {
    expect(outcomeBarLabel('Metformin', counts(13, 1, 0, 1))).toBe(
      'Metformin: 13 taken on time, 1 confirmed late, 1 not confirmed',
    );
    expect(outcomeBarLabel('Amlodipine', counts(6, 0, 1, 1))).toBe(
      'Amlodipine: 6 taken on time, 1 skipped on purpose, 1 not confirmed',
    );
    expect(outcomeBarLabel('X', counts(0, 0, 0, 0))).toBe('X: no doses yet');
  });
});

describe('summarySentence (D7)', () => {
  it('with and without late doses', () => {
    expect(summarySentence(counts(19, 1, 1, 2))).toBe(
      '19 of 22 doses that were due were taken on time. 1 more was taken late.',
    );
    expect(summarySentence(counts(19, 2, 1, 2))).toBe(
      '19 of 23 doses that were due were taken on time. 2 more were taken late.',
    );
    expect(summarySentence(counts(5, 0, 0, 1))).toBe('5 of 6 doses that were due were taken on time.');
    expect(summarySentence(counts(0, 0, 2, 0))).toBe('No doses were due in this period yet.');
  });
});

describe('an as-needed intake in History (it-9 D6)', () => {
  it('has its own label and tone, and a line with no due time', () => {
    expect(HISTORY_OUTCOME_LABELS.asNeeded).toBe('As needed');
    expect(HISTORY_OUTCOME_TONES.asNeeded).toBe('neutral');
    expect(HISTORY_OUTCOME_LABELS.onTime).toBe('Taken');
    const row = historyRow({ day: '2026-11-12', localTime: '14:05', outcome: 'asNeeded', confirmedTime: '14:05' });
    expect(historyLine(row)).toBe(t('Taken at 2:05 pm, 12 Nov'));
  });
});

describe('history lines', () => {
  it('each outcome', () => {
    const base = { day: '2026-09-19', localTime: '20:00' };
    expect(historyLine(historyRow({ ...base, outcome: 'onTime', confirmedTime: '20:03' }))).toBe(
      t('Due 8:00 pm, 19 Sep · Confirmed 8:03 pm'),
    );
    expect(historyLine(historyRow({ ...base, localTime: '14:00', outcome: 'late', confirmedTime: '16:20' }))).toBe(
      t('Due 2:00 pm, 19 Sep · Confirmed late 4:20 pm'),
    );
    expect(historyLine(historyRow({ ...base, localTime: '21:00', outcome: 'skipped', skippedTime: '21:02' }))).toBe(
      t('Due 9:00 pm, 19 Sep · Skipped 9:02 pm'),
    );
    expect(historyLine(historyRow({ ...base, outcome: 'notConfirmed' }))).toBe(t('Due 8:00 pm, 19 Sep'));
    expect(historyLine(historyRow({ ...base, outcome: 'onTime', confirmedTime: null }))).toBe(t('Due 8:00 pm, 19 Sep'));
    expect(
      historyLine(historyRow({ ...base, outcome: 'onTime', confirmedTime: '00:10', confirmedDay: '2026-09-20' })),
    ).toBe(t('Due 8:00 pm, 19 Sep · Confirmed 12:10 am, 20 Sep'));
  });

  it('a window dose and a withdrawn note', () => {
    const w = historyRow({ day: '2026-09-19', localTime: '17:00', window: 'evening', outcome: 'notConfirmed', withdrawnTime: '20:05' });
    expect(historyLine(w)).toBe('Due in the evening, 19 Sep');
    expect(withdrawnLine(w)).toBe(t('Confirmation withdrawn at 8:05 pm'));
    expect(withdrawnLine(historyRow({ day: '2026-09-19', outcome: 'onTime' }))).toBeNull();
  });

  it('missed-dose cards', () => {
    const row = historyRow({ day: '2026-09-17', localTime: '08:00', outcome: 'notConfirmed' });
    expect(missedLine(row)).toBe(t('Thu 17 Sep · scheduled 8:00 am'));
    expect(missedLine({ ...row, window: 'morning' })).toBe('Thu 17 Sep · scheduled in the morning');
    expect(medicineTitle(row, true)).toBe('Metformin 500 mg tablet');
    expect(medicineTitle(row)).toBe('Metformin 500 mg');
    expect(missedHeader('14 – 20 September 2026', 3)).toBe('14 – 20 September 2026 · 3 doses not confirmed in time');
    expect(missedHeader('x', 1)).toBe('x · 1 dose not confirmed in time');
    expect(clockText('00:00')).toBe(t('12:00 am'));
  });
});

describe('compare and trend', () => {
  it('count and percent changes', () => {
    expect([countChange(18, 19), countChange(2, 1), countChange(0, 0)]).toEqual(['+1', '−1', '0']);
    expect(percentChange(82, 86)).toBe('+4 points');
    expect(percentChange(86, 85)).toBe('−1 point');
    expect(percentChange(86, 86)).toBe('0 points');
    expect(percentChange(null, 86)).toBe('–');
    expect(percentText(null)).toBe('–');
    expect(percentText(86)).toBe('86%');
  });

  it('preview line (D7)', () => {
    expect(previewLine({ from: '2026-09-01', to: '2026-09-30' }, 2, counts(78, 4, 2, 6))).toBe(
      '1 – 30 Sep 2026 · 2 medicines, 88 doses, 89% on time',
    );
    expect(previewLine({ from: '2026-09-14', to: '2026-09-14' }, 1, counts(0, 0, 0, 0))).toBe(
      '14 Sep 2026 · 1 medicine, 0 doses, nothing due yet',
    );
  });

  it('trend text, with a dash where nothing was due', () => {
    const point = (start: string, onTime: number, nc: number) => ({ start, onTime, late: 0, skipped: 0, notConfirmed: nc });
    expect(trendText([point('2026-07-01', 78, 22), point('2026-08-01', 0, 0), point('2026-09-01', 87, 13)], 'month')).toBe(
      'Jul 78% · Aug – · Sep 87%',
    );
    expect(trendText([point('2026-09-14', 1, 0)], 'week')).toBe('14 Sep 100%');
    expect(DIRECTION_TEXT.rising).toBe('Rising ↑');
  });
});

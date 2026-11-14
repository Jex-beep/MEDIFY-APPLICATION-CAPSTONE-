import {
  CARD_BODY,
  CONFIRM_IN_APP,
  eventDescription,
  eventSummary,
  mealLine,
  savedNotice,
  stepRange,
  windowLine,
} from './calendar-copy';

describe('calendar copy (it-8 D3)', () => {
  it('writes the window and meal lines with plain spaces', () => {
    expect(windowLine('morning')).toBe('Take any time from 6:00 am to 11:00 am.');
    expect(windowLine('evening')).toBe('Take any time from 5:00 pm to 10:00 pm.');
    expect(mealLine('beforeMeal')).toBe('Take before a meal.');
    expect(mealLine('afterMeal')).toBe('Take after a meal.');
    expect(mealLine('none')).toBeNull();
  });

  it('titles an event with name and amount', () => {
    expect(eventSummary(' Metformin ', '500 mg')).toBe('Metformin 500 mg');
  });

  it('describes a reducing-dose step and the day it was copied', () => {
    const text = eventDescription({
      window: null,
      meal: 'afterMeal',
      step: { dosage: '20 mg', startDate: '2026-10-01', endDate: '2026-10-07' },
      copiedOn: '2026-11-12',
    });
    expect(text.split('\n')).toEqual([
      'Take after a meal.',
      'Reducing dose: 20 mg from 1 Oct to 7 Oct 2026.',
      CONFIRM_IN_APP,
      'Copied from Medify on 12 Nov 2026. If your medicines change, save your schedule again.',
    ]);
    expect(stepRange({ startDate: '2026-12-28', endDate: '2027-01-03' })).toBe('28 Dec 2026 to 3 Jan 2027');
  });

  it('every copy says dismissing a reminder does not confirm a dose', () => {
    expect(CARD_BODY).toMatch(/dismissing a calendar reminder does not confirm a dose/);
    const description = eventDescription({ window: 'morning', meal: 'none', step: null, copiedOn: '2026-11-12' });
    expect(description).toMatch(/Dismissing or completing this calendar event does not record the dose/);
    expect(description.startsWith('Take any time from 6:00 am to 11:00 am.')).toBe(true);
  });

  it('never claims the file was saved (C54)', () => {
    const downloaded = savedNotice('downloaded', 'Medify-schedule-Rosa-20261112-093007.ics');
    expect(`${downloaded.title} ${downloaded.body}`).not.toMatch(/saved/i);
    expect(downloaded.body).toContain('Medify-schedule-Rosa-20261112-093007.ics');
    const shared = savedNotice('shared', 'x.ics');
    expect(`${shared.title} ${shared.body}`).not.toMatch(/has been saved|was saved/i);
    expect(shared.body).toContain('If you saved or opened it');
    expect(savedNotice('shareUnavailable', null)).toEqual({
      title: 'This phone cannot share files from Medify, so no calendar file was saved.',
      body: null,
    });
    expect(savedNotice('downloaded', null).body).toContain('Open the file');
  });
});

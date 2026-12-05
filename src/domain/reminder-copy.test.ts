import { NBSP } from '@/lib/format';

import { REMINDER_COPY, reminderBody, reminderTitle } from './reminder-copy';
import { at, dose } from './reminder-test-helpers';

describe('reminder notification text (it-10 D4, mockup 172)', () => {
  it('matches 172 for a fixed-time dose', () => {
    expect(reminderTitle(dose())).toBe(`Metformin — 8:00${NBSP}pm`);
    expect(reminderBody(dose())).toBe(
      `500${NBSP}mg tablet. After a meal. Open Medify to confirm when you have taken it.`,
    );
  });

  it('names the window for a window dose', () => {
    expect(reminderTitle(dose({ window: 'morning', scheduledAt: at(6) }))).toBe('Metformin — Morning');
  });

  it('leaves out the meal sentence and the form when there is none', () => {
    expect(reminderBody(dose({ meal: 'none', form: ' ' }))).toBe(
      `500${NBSP}mg. Open Medify to confirm when you have taken it.`,
    );
    expect(reminderBody(dose({ meal: 'beforeMeal', form: 'Tablet' }))).toContain('tablet. Before a meal.');
  });

  it('never gives dosing advice or says a dose was taken', () => {
    const all = [...Object.values(REMINDER_COPY), reminderTitle(dose()), reminderBody(dose())].join(' ').toLowerCase();
    for (const word of ['safe', 'too soon', 'maximum', 'overdose', 'recorded as taken', 'take it now']) {
      expect(all).not.toContain(word);
    }
  });

  it('has every string the screens need', () => {
    for (const value of Object.values(REMINDER_COPY)) expect(value.trim().length).toBeGreaterThan(0);
  });

  it('asks for exact alarms in plain words, naming the system setting (it-19 D2)', () => {
    expect(REMINDER_COPY.exactTitle).toBe('Let reminders ring on time');
    expect(REMINDER_COPY.exactBody).toContain('“Alarms & reminders”');
    expect(REMINDER_COPY.exactAllow).toBe('Allow on time reminders');
    expect(REMINDER_COPY.batteryHint).toContain('Unrestricted');
  });
});

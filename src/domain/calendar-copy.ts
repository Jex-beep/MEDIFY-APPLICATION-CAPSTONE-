import type { MealRelation, PeriodOfDay, TaperStep } from '@/data/types';
import { formatDayMonth, formatShortDate, fromDayKey } from '@/lib/dates';
import { formatWindow, NBSP } from '@/lib/format';

import { WINDOWS } from './dose-rules';

/** Calendar export copy (it-8 D3, D7; FR-42, FR-43). Honest: a file is a copy, not tracking. */

const plain = (s: string) => s.split(NBSP).join(' ');

/** Event title: "Metformin 500 mg" (for a reducing dose, the step's amount). */
export function eventSummary(name: string, dosage: string): string {
  return plain(`${name.trim()} ${dosage.trim()}`.trim());
}

export function windowLine(window: PeriodOfDay): string {
  return `Take any time from ${plain(formatWindow(WINDOWS[window]))}.`;
}

export function mealLine(meal: MealRelation): string | null {
  if (meal === 'beforeMeal') return 'Take before a meal.';
  if (meal === 'afterMeal') return 'Take after a meal.';
  return null;
}

/** "1 Oct to 7 Oct 2026", or "28 Dec 2026 to 3 Jan 2027" across a year. */
export function stepRange(step: Pick<TaperStep, 'startDate' | 'endDate'>): string {
  const start = fromDayKey(step.startDate);
  const end = fromDayKey(step.endDate);
  const from = start.getFullYear() === end.getFullYear() ? formatDayMonth(start) : formatShortDate(start);
  return `${from} to ${formatShortDate(end)}`;
}

export function taperLine(step: Pick<TaperStep, 'dosage' | 'startDate' | 'endDate'>): string {
  return plain(`Reducing dose: ${step.dosage.trim()} from ${stepRange(step)}.`);
}

export const CONFIRM_IN_APP =
  'Confirm this dose in Medify. Dismissing or completing this calendar event does not record the dose, and Medify never sees your calendar.';

/** "Copied from Medify on 12 Nov 2026. …", with the day in the account's timezone. */
export function copiedLine(dayKey: string): string {
  return `Copied from Medify on ${formatShortDate(fromDayKey(dayKey))}. If your medicines change, save your schedule again.`;
}

export interface DescriptionInput {
  window: PeriodOfDay | null;
  meal: MealRelation;
  step: Pick<TaperStep, 'dosage' | 'startDate' | 'endDate'> | null;
  copiedOn: string;
}

export function eventDescription(input: DescriptionInput): string {
  const lines = [
    input.window ? windowLine(input.window) : null,
    mealLine(input.meal),
    input.step ? taperLine(input.step) : null,
    CONFIRM_IN_APP,
    copiedLine(input.copiedOn),
  ];
  return lines.filter((l): l is string => l !== null).join('\n');
}

// ---- Medicines screen (151, 152, 176) ----

export const CARD_TITLE = 'Add these times to your calendar';
export const CARD_BODY =
  'Saves a file you can open in Google Calendar, Apple Calendar or Outlook, so your doses appear alongside the rest of your day. It is a copy taken now — Medify still does the tracking, and dismissing a calendar reminder does not confirm a dose.';
export const CARD_PRIVACY =
  'The file includes your medicine names, so anyone who can see your calendar will see them.';
export const CARD_BUTTON = 'Save my schedule';

export const LOAD_FAILED =
  'Medify could not load your medicines, so no file was made. Check your connection and try again.';
export const NOTHING_TO_ADD =
  'None of your medicines has set times to add. Medicines taken only when needed, and stopped medicines, are left out.';
export const SAVE_FAILED = 'Medify could not make your calendar file. Try again.';

const SNAPSHOT =
  'It is a snapshot — save it again if you change a medicine, and remove the old Medify events first.';

export type SavedKind = 'downloaded' | 'shared' | 'shareUnavailable';

export interface NoticeCopy {
  title: string;
  body: string | null;
}

/** The confirmation after Save my schedule. Never claims a file was saved (C54). */
export function savedNotice(kind: SavedKind, fileName: string | null): NoticeCopy {
  switch (kind) {
    case 'downloaded':
      return {
        title: 'Your schedule is downloading as a calendar file.',
        body: `Open ${fileName ?? 'the file'} from your Downloads to add these times to your own calendar. ${SNAPSHOT}`,
      };
    case 'shared':
      return {
        title: 'Your calendar file is ready.',
        body: `If you saved or opened it, your calendar can show these times. ${SNAPSHOT}`,
      };
    case 'shareUnavailable':
      return { title: 'This phone cannot share files from Medify, so no calendar file was saved.', body: null };
  }
}

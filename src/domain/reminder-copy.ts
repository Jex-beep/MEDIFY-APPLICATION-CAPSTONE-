import type { DoseView, MealRelation, PeriodOfDay } from '@/data/types';
import { formatTime, keepUnitTogether } from '@/lib/format';

/**
 * Words for dose reminders (it-10 D4, D6). The notification follows mockup 172 and, like the
 * server's prompt, names the medicine: it is the person's own phone. It only ever invites the
 * person to open Medify and confirm; it never says a dose was taken and gives no dosing advice.
 */

const WINDOW_NAMES: Readonly<Record<PeriodOfDay, string>> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
};

const MEAL_SENTENCES: Readonly<Record<MealRelation, string | null>> = {
  beforeMeal: 'Before a meal.',
  afterMeal: 'After a meal.',
  none: null,
};

const OPEN_TO_CONFIRM = 'Open Medify to confirm when you have taken it.';

/** "Metformin — 8:00 pm", or "Metformin — Morning" for a window dose. */
export function reminderTitle(dose: DoseView): string {
  const { timing } = dose.schedule;
  const when = timing.kind === 'window' ? WINDOW_NAMES[timing.window] : formatTime(dose.scheduledAt);
  return `${dose.medication.name} — ${when}`;
}

/** "500 mg tablet. After a meal. Open Medify to confirm when you have taken it." */
export function reminderBody(dose: DoseView): string {
  const dosage = keepUnitTogether(dose.medication.dosage);
  const form = dose.medication.form.trim().toLowerCase();
  const strength = form ? `${dosage} ${form}.` : `${dosage}.`;
  return [strength, MEAL_SENTENCES[dose.mealRelation], OPEN_TO_CONFIRM].filter(Boolean).join(' ');
}

/** Every string the reminder screens need, in plain language (NFR). */
export const REMINDER_COPY = {
  channelName: 'Dose reminders',
  channelDescription: 'Tells you when a medicine is due.',
  promptTitle: 'Turn on dose reminders?',
  promptBody:
    'Medify can show a reminder on this phone when a medicine is due. Tapping it opens the dose so you can confirm it. A reminder never records a dose for you.',
  turnOn: 'Turn on reminders',
  notNow: 'Not now',
  settingTitle: 'Dose reminders',
  settingLabel: 'Dose reminders on this phone',
  settingHint: 'A reminder appears when a medicine is due. It shows the medicine’s name and strength.',
  keepOpenNote:
    'Reminders are set for the next two days. Open Medify at least every two days to keep them coming.',
  blockedTitle: 'Reminders are turned off in your phone’s settings',
  blockedBody:
    'To get dose reminders, open your phone’s settings for Medify, choose Notifications, and allow them. Then come back here.',
  openSettings: 'Open phone settings',
  openSettingsFailed:
    'Your phone’s settings could not be opened from here. Open the Settings app, choose Apps, then Medify.',
  unsupportedBody:
    'Dose reminders appear on the Medify app for Android phones. They are not available in a web browser.',
  inactiveBody: 'Dose reminders are off while your account is not active.',
  syncFailed: 'We could not update your reminders just now. Medify will try again the next time you open it.',
  exactTitle: 'Let reminders ring on time',
  exactBody:
    'Your phone may delay Medify’s reminders. Allow “Alarms & reminders” for Medify so each one comes at the dose time.',
  exactAllow: 'Allow on time reminders',
  batteryHint: 'On Samsung phones, also set Settings › Apps › Medify › Battery to Unrestricted.',
  turnedOn: 'Dose reminders are on for this phone.',
  turnedOff: 'Dose reminders are off for this phone.',
  tapAlreadyLogged: 'You have already logged this dose. You do not need to do anything.',
  tapSkipped: 'You recorded this dose as skipped.',
  tapNotOpen: 'This dose cannot be confirmed yet. Its card shows when it can.',
  tapClosed: 'This dose can no longer be confirmed.',
  tapGone: 'That reminder was for a dose that is no longer on today’s list.',
} as const;

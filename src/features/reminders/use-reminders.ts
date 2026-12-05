import { useSyncExternalStore } from 'react';

import type { ReminderState, ReminderStatus } from './reminder-controller';
import { reminders } from './reminders';

export interface UseRemindersResult extends ReminderState {
  /** Asks the phone (a tap must lead here), stores the choice and schedules. */
  turnOn(): Promise<ReminderStatus>;
  turnOff(): Promise<void>;
  /** Opens "Alarms & reminders" for Medify (it-19 D1). */
  allowExactAlarms(): Promise<void>;
}

/** Reminder status and actions for the Today cards and My Account (it-10 D6, it-19 D2). */
export function useReminders(): UseRemindersResult {
  const state = useSyncExternalStore(reminders.subscribe, reminders.getState, reminders.getState);
  return { ...state, turnOn: reminders.turnOn, turnOff: reminders.turnOff, allowExactAlarms: reminders.allowExactAlarms };
}

import { useSyncExternalStore } from 'react';

import type { ReminderState, ReminderStatus } from './reminder-controller';
import { reminders } from './reminders';

export interface UseRemindersResult extends ReminderState {
  /** Asks the phone (a tap must lead here), stores the choice and schedules. */
  turnOn(): Promise<ReminderStatus>;
  turnOff(): Promise<void>;
}

/** Reminder status and the on/off actions for the Today card and My Account (it-10 D6). */
export function useReminders(): UseRemindersResult {
  const state = useSyncExternalStore(reminders.subscribe, reminders.getState, reminders.getState);
  return { ...state, turnOn: reminders.turnOn, turnOff: reminders.turnOff };
}

import type { DoseView } from '@/data/types';
import type { Notifier } from '@/lib/notifications/notifier';
import type { ReminderSettingsStorage } from '@/lib/reminder-settings-storage';

/**
 * `checking` until the first look at the phone; `ask`: not chosen yet, or the system can still
 * be asked; `blocked`: only the phone's settings can allow notifications (it-10 D6).
 */
export type ReminderStatus = 'unsupported' | 'checking' | 'ask' | 'on' | 'off' | 'blocked';

/** Android "Alarms & reminders" (it-19 D1). `unknown`: not read, unreadable, or cannot be asked. */
export type ExactAlarmStatus = 'allowed' | 'notAllowed' | 'unknown';

export interface ReminderState {
  status: ReminderStatus;
  isBusy: boolean;
  /** The last attempt to bring the phone's reminders up to date did not fully work. */
  lastSyncFailed: boolean;
  /**
   * The person turned reminders on for this phone. With `blocked` it means reminders they
   * asked for have stopped (the permission was taken away), which Today must say.
   */
  isWanted: boolean;
  exactAlarms: ExactAlarmStatus;
}

export interface ReminderDeps {
  notifier: Notifier;
  doses: { listBetween(from: Date, to: Date): Promise<DoseView[]> };
  settings: ReminderSettingsStorage;
  now(): Date;
}

export interface ReminderController {
  getState(): ReminderState;
  subscribe(listener: () => void): () => void;
  /** The signed-in, active account whose doses are reminded. Another account is cleared first. */
  bind(ownerId: string): Promise<void>;
  /** Sign-out, account switch, deactivation: nothing stays scheduled or in the tray. */
  clear(): Promise<void>;
  /** Brings the phone in line with the server's doses. One run at a time. */
  sync(): Promise<void>;
  /** Just confirmed or skipped on this phone: its reminder goes at once (FR-29). */
  doseHandled(doseId: string): Promise<void>;
  turnOn(): Promise<ReminderStatus>;
  turnOff(): Promise<void>;
  /**
   * Opens "Alarms & reminders", then syncs. Never holds `isBusy`: if the person takes the access
   * away there, Android restarts the app and the call never returns (it-19 D1).
   */
  allowExactAlarms(): Promise<void>;
}

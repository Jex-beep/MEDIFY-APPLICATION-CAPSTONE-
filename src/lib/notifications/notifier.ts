/**
 * The narrow port between Medify's reminders and the phone's notification system (it-10 D8).
 * The controller is tested against fakes; the real adapter is device-notifier.ts.
 */

export interface DevicePermission {
  isGranted: boolean;
  /** False once the system will not show its prompt again: only the phone's settings can allow. */
  canAskAgain: boolean;
}

/** Android 12+ "Alarms & reminders" (it-19 D1). Without it, reminders may come late. */
export interface ExactAlarmAccess {
  isAllowed: boolean;
  /** False when the app cannot send the person to the setting. */
  canAsk: boolean;
}

export interface ReminderRequest {
  identifier: string;
  title: string;
  body: string;
  /** The absolute instant to fire at. */
  fireAt: Date;
  data: Record<string, unknown>;
}

export interface DeviceNotification {
  identifier: string;
  data: unknown;
}

export interface NotificationTap {
  data: unknown;
  /** A plain tap on the notification body, not an action button. */
  isDefaultAction: boolean;
}

export interface Notifier {
  /** False on the web: no call below does anything there. */
  readonly isSupported: boolean;
  getPermission(): Promise<DevicePermission>;
  /** Creates the Android channel first (the Android 13 prompt needs one), then asks. */
  requestPermission(): Promise<DevicePermission>;
  /** Checks, without showing anything. Always allowed below Android 12, on iOS and on the web. */
  getExactAlarms(): Promise<ExactAlarmAccess>;
  /**
   * Opens the system "Alarms & reminders" screen; resolves when the person comes back. If they
   * take the access away there, Android restarts the app and this never resolves.
   */
  openExactAlarmSettings(): Promise<ExactAlarmAccess>;
  listScheduled(): Promise<DeviceNotification[]>;
  schedule(request: ReminderRequest): Promise<void>;
  cancel(identifier: string): Promise<void>;
  /** Notifications already shown and still in the tray. */
  listDelivered(): Promise<DeviceNotification[]>;
  dismiss(identifier: string): Promise<void>;
  /** Cancels everything scheduled and removes everything delivered. */
  clearAll(): Promise<void>;
  /** Taps, including the one that started the app. Returns the cleanup. */
  onTap(listener: (tap: NotificationTap) => void): () => void;
}

const DENIED: DevicePermission = { isGranted: false, canAskAgain: false };
const NO_EXACT_LIMIT: ExactAlarmAccess = { isAllowed: true, canAsk: false };

/** Web and mock mode: no reminders (it-10 D8). */
export const UNSUPPORTED_NOTIFIER: Notifier = {
  isSupported: false,
  getPermission: async () => DENIED,
  requestPermission: async () => DENIED,
  getExactAlarms: async () => NO_EXACT_LIMIT,
  openExactAlarmSettings: async () => NO_EXACT_LIMIT,
  listScheduled: async () => [],
  schedule: async () => {},
  cancel: async () => {},
  listDelivered: async () => [],
  dismiss: async () => {},
  clearAll: async () => {},
  onTap: () => () => {},
};

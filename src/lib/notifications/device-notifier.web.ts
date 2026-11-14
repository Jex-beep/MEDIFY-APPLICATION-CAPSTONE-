import { UNSUPPORTED_NOTIFIER, type Notifier } from './notifier';

/** The web has no dose reminders (it-10 D8): expo-notifications is never loaded there. */
export function createDeviceNotifier(): Notifier {
  return UNSUPPORTED_NOTIFIER;
}

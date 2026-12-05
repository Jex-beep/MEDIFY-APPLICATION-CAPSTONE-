import * as Notifications from 'expo-notifications';
import { AndroidImportance, AndroidNotificationVisibility, IosAuthorizationStatus } from 'expo-notifications';
import { Platform } from 'react-native';

import { REMINDER_COPY } from '@/domain/reminder-copy';

import type { DeviceNotification, DevicePermission, ExactAlarmAccess, Notifier } from './notifier';

/**
 * expo-notifications (SDK 58) behind the Notifier port: local notifications only, no push
 * token. Thin by design, checked on a phone (excluded from unit coverage). Android and iOS;
 * the web build uses device-notifier.web.ts.
 */

/** Importance, sound and lock-screen visibility are fixed once a channel exists on a phone. */
const CHANNEL_ID = 'dose-reminders';

/**
 * How Android delivers a reminder (it-19 D1, Q1). 'alarmClock' uses setAlarmClock(), which the
 * system never delays (meant for alarm clocks and medication reminders) but shows the alarm
 * icon while one is pending. 'bestEffort' uses setExactAndAllowWhileIdle(), which some phones
 * defer by minutes. Both need "Alarms & reminders"; without it Android falls back to inexact.
 * Switching needs no rebuild.
 */
const REMINDER_DELIVERY: Notifications.NotificationDelivery = 'alarmClock';

/** iOS and the web have no such limit. */
const NO_EXACT_LIMIT: ExactAlarmAccess = { isAllowed: true, canAsk: false };

function exactFrom(response: { granted: boolean; canAskAgain: boolean }): ExactAlarmAccess {
  return { isAllowed: response.granted, canAsk: response.canAskAgain };
}

let channelReady: Promise<unknown> | null = null;

/** Created once per launch; a failure is retried on the next call. */
function ensureChannel(): Promise<unknown> {
  if (Platform.OS !== 'android') return Promise.resolve();
  channelReady ??= createChannel().catch((error: unknown) => {
    channelReady = null;
    throw error;
  });
  return channelReady;
}

function createChannel(): Promise<unknown> {
  return Notifications.setNotificationChannelAsync(CHANNEL_ID, {
    name: REMINDER_COPY.channelName,
    description: REMINDER_COPY.channelDescription,
    // A due dose is time-critical: heads-up, with sound and vibration.
    importance: AndroidImportance.HIGH,
    // The phone's own "hide sensitive content" setting decides what a locked screen shows.
    lockscreenVisibility: AndroidNotificationVisibility.PRIVATE,
    enableVibrate: true,
    showBadge: false,
  });
}

function permissionFrom(status: Notifications.NotificationPermissionsStatus): DevicePermission {
  const isProvisional = status.ios?.status === IosAuthorizationStatus.PROVISIONAL;
  return { isGranted: status.granted || isProvisional, canAskAgain: status.canAskAgain };
}

function fromRequest(request: Notifications.NotificationRequest): DeviceNotification {
  return { identifier: request.identifier, data: request.content.data };
}

function tapFrom(response: Notifications.NotificationResponse) {
  return {
    data: response.notification.request.content.data,
    isDefaultAction: response.actionIdentifier === Notifications.DEFAULT_ACTION_IDENTIFIER,
  };
}

export function createDeviceNotifier(): Notifier {
  // In the foreground the reminder still shows: the person may be on another tab.
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });

  return {
    isSupported: true,
    getPermission: async () => permissionFrom(await Notifications.getPermissionsAsync()),
    requestPermission: async () => {
      await ensureChannel();
      return permissionFrom(await Notifications.requestPermissionsAsync());
    },
    getExactAlarms: async () =>
      Platform.OS === 'android' ? exactFrom(await Notifications.getExactAlarmPermissionsAsync()) : NO_EXACT_LIMIT,
    // Rejects if SCHEDULE_EXACT_ALARM is not declared (app.json); never resolves after a revoke.
    openExactAlarmSettings: async () =>
      Platform.OS === 'android' ? exactFrom(await Notifications.requestExactAlarmPermissionsAsync()) : NO_EXACT_LIMIT,
    listScheduled: async () => (await Notifications.getAllScheduledNotificationsAsync()).map(fromRequest),
    schedule: async (request) => {
      await ensureChannel();
      await Notifications.scheduleNotificationAsync({
        identifier: request.identifier,
        content: { title: request.title, body: request.body, data: request.data },
        // An absolute instant: correct across DST and when the phone is in another time zone.
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.DATE,
          date: request.fireAt,
          channelId: CHANNEL_ID,
          delivery: REMINDER_DELIVERY,
        },
      });
    },
    cancel: (identifier) => Notifications.cancelScheduledNotificationAsync(identifier),
    listDelivered: async () =>
      (await Notifications.getPresentedNotificationsAsync()).map((n) => fromRequest(n.request)),
    dismiss: (identifier) => Notifications.dismissNotificationAsync(identifier),
    clearAll: async () => {
      await Notifications.cancelAllScheduledNotificationsAsync();
      await Notifications.dismissAllNotificationsAsync();
    },
    onTap: (listener) => {
      // The tap that started the app, read once and cleared so it is never handled again.
      const last = Notifications.getLastNotificationResponse();
      if (last) {
        Notifications.clearLastNotificationResponse();
        listener(tapFrom(last));
      }
      const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
        Notifications.clearLastNotificationResponse();
        listener(tapFrom(response));
      });
      return () => subscription.remove();
    },
  };
}

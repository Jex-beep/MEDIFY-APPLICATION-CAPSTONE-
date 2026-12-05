import { fireEvent, render, screen } from '@testing-library/react-native';
import * as Linking from 'expo-linking';
import { AccessibilityInfo } from 'react-native';

import { REMINDER_COPY } from '@/domain/reminder-copy';

import type { ReminderStatus } from './reminder-controller';
import { ReminderSettingsCard } from './ReminderSettingsCard';
import type { UseRemindersResult } from './use-reminders';

jest.mock('expo-linking', () => ({ openSettings: jest.fn(async () => {}) }));

let mockReminders: UseRemindersResult;
jest.mock('./use-reminders', () => ({ useReminders: () => mockReminders }));

function fakeReminders(status: ReminderStatus, overrides: Partial<UseRemindersResult> = {}): UseRemindersResult {
  return {
    status,
    isBusy: false,
    lastSyncFailed: false,
    isWanted: false,
    exactAlarms: 'unknown',
    allowExactAlarms: jest.fn(async () => {}),
    turnOn: jest.fn(async () => 'on' as const),
    turnOff: jest.fn(async () => {}),
    ...overrides,
  };
}

const switchRow = () => screen.queryByRole('switch');

describe('ReminderSettingsCard (it-10 D6, D8)', () => {
  beforeEach(() => {
    jest.spyOn(AccessibilityInfo, 'announceForAccessibility').mockImplementation(() => {});
  });

  it.each<[ReminderStatus, boolean]>([
    ['on', true],
    ['off', false],
    ['ask', false],
  ])('%s: the switch, its hint and the two-day note', async (status, isOn) => {
    mockReminders = fakeReminders(status);
    await render(<ReminderSettingsCard isActive />);
    expect(screen.getByRole('header', { name: REMINDER_COPY.settingTitle })).toBeTruthy();
    expect(switchRow()?.props.accessibilityState).toEqual({ checked: isOn });
    expect(screen.getByText(REMINDER_COPY.settingHint)).toBeTruthy();
    expect(screen.getByText(REMINDER_COPY.keepOpenNote)).toBeTruthy();
  });

  it('turns reminders on from the switch and says so', async () => {
    mockReminders = fakeReminders('off');
    await render(<ReminderSettingsCard isActive />);
    await fireEvent.press(switchRow()!);
    expect(mockReminders.turnOn).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(REMINDER_COPY.turnedOn);
  });

  it('turns reminders off from the switch and says so', async () => {
    mockReminders = fakeReminders('on');
    await render(<ReminderSettingsCard isActive />);
    await fireEvent.press(switchRow()!);
    expect(mockReminders.turnOff).toHaveBeenCalledTimes(1);
    expect(AccessibilityInfo.announceForAccessibility).toHaveBeenCalledWith(REMINDER_COPY.turnedOff);
  });

  it('ignores the switch while busy', async () => {
    mockReminders = fakeReminders('off', { isBusy: true });
    await render(<ReminderSettingsCard isActive />);
    await fireEvent.press(switchRow()!);
    expect(mockReminders.turnOn).not.toHaveBeenCalled();
  });

  it('blocked: the switch off, the explanation and "Open phone settings"', async () => {
    mockReminders = fakeReminders('blocked');
    await render(<ReminderSettingsCard isActive />);
    expect(switchRow()?.props.accessibilityState).toEqual({ checked: false });
    expect(screen.getByText(REMINDER_COPY.blockedBody)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.openSettings }));
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  });

  it('unsupported (web, mock mode): no switch, explains reminders are on the phone app', async () => {
    mockReminders = fakeReminders('unsupported', { lastSyncFailed: true });
    await render(<ReminderSettingsCard isActive />);
    expect(switchRow()).toBeNull();
    expect(screen.getByText(REMINDER_COPY.unsupportedBody)).toBeTruthy();
    expect(screen.queryByText(REMINDER_COPY.syncFailed)).toBeNull();
  });

  it('a failed update is shown as an alert', async () => {
    mockReminders = fakeReminders('on', { lastSyncFailed: true });
    await render(<ReminderSettingsCard isActive />);
    expect(screen.getByRole('alert')).toHaveTextContent(REMINDER_COPY.syncFailed);
  });

  it('an inactive account: no switch, says reminders are off', async () => {
    mockReminders = fakeReminders('on');
    await render(<ReminderSettingsCard isActive={false} />);
    expect(switchRow()).toBeNull();
    expect(screen.getByText(REMINDER_COPY.inactiveBody)).toBeTruthy();
  });

  it('on but exact alarms not allowed: the sentence, the button and the Samsung battery hint', async () => {
    mockReminders = fakeReminders('on', { exactAlarms: 'notAllowed' });
    await render(<ReminderSettingsCard isActive />);
    expect(screen.getByText(REMINDER_COPY.exactBody)).toBeTruthy();
    expect(screen.getByText(REMINDER_COPY.batteryHint)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.exactAllow }));
    expect(mockReminders.allowExactAlarms).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: REMINDER_COPY.openSettings })).toBeTruthy();
  });

  it.each<[ReminderStatus, UseRemindersResult['exactAlarms']]>([
    ['on', 'allowed'],
    ['on', 'unknown'],
    ['off', 'notAllowed'],
  ])('%s with exact alarms %s: no exact-alarm line', async (status, exactAlarms) => {
    mockReminders = fakeReminders(status, { exactAlarms });
    await render(<ReminderSettingsCard isActive />);
    expect(screen.queryByText(REMINDER_COPY.exactBody)).toBeNull();
    expect(screen.queryByText(REMINDER_COPY.batteryHint)).toBeNull();
  });

  it('shows nothing while the phone is still being checked', async () => {
    mockReminders = fakeReminders('checking');
    await render(<ReminderSettingsCard isActive />);
    expect(screen.queryByText(REMINDER_COPY.settingTitle)).toBeNull();
  });
});

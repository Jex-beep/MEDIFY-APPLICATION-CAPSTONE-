import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import * as Linking from 'expo-linking';

import { REMINDER_COPY } from '@/domain/reminder-copy';

import type { ReminderStatus } from './reminder-controller';
import { ReminderPromptCard } from './ReminderPromptCard';
import type { UseRemindersResult } from './use-reminders';

jest.mock('expo-linking', () => ({ openSettings: jest.fn(async () => {}) }));

const mockPrefs = { stored: new Map<string, string>() };
jest.mock('@/lib/device-prefs', () => ({
  devicePrefs: {
    read: jest.fn(async (key: string) => mockPrefs.stored.get(key) ?? null),
    write: jest.fn(async (key: string, value: string) => {
      mockPrefs.stored.set(key, value);
    }),
  },
}));

let mockReminders: UseRemindersResult;
jest.mock('./use-reminders', () => ({ useReminders: () => mockReminders }));

function fakeReminders(status: ReminderStatus, turnOnResult: ReminderStatus = 'on'): UseRemindersResult {
  return {
    status,
    isBusy: false,
    lastSyncFailed: false,
    isWanted: false,
    exactAlarms: 'unknown',
    allowExactAlarms: jest.fn(async () => {}),
    turnOn: jest.fn(async () => {
      mockReminders = { ...mockReminders, status: turnOnResult };
      return turnOnResult;
    }),
    turnOff: jest.fn(async () => {}),
  };
}

describe('ReminderPromptCard (it-10 D6)', () => {
  it('asks once there is a scheduled dose, and turns reminders on', async () => {
    mockReminders = fakeReminders('ask');
    const view = await render(<ReminderPromptCard hasDoses />);
    expect(screen.getByText(REMINDER_COPY.promptTitle)).toBeTruthy();
    expect(screen.getByText(REMINDER_COPY.promptBody)).toBeTruthy();
    const turnOn = mockReminders.turnOn;
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.turnOn }));
    expect(turnOn).toHaveBeenCalledTimes(1);
    await view.rerender(<ReminderPromptCard hasDoses />);
    expect(screen.queryByText(REMINDER_COPY.promptTitle)).toBeNull();
  });

  it('shows nothing without a scheduled dose', async () => {
    mockReminders = fakeReminders('ask');
    await render(<ReminderPromptCard hasDoses={false} />);
    expect(screen.queryByText(REMINDER_COPY.promptTitle)).toBeNull();
  });

  it.each<ReminderStatus>(['checking', 'unsupported', 'on', 'off', 'blocked'])(
    'shows nothing while the status is %s',
    async (status) => {
      mockReminders = fakeReminders(status);
      await render(<ReminderPromptCard hasDoses />);
      expect(screen.queryByText(REMINDER_COPY.promptTitle)).toBeNull();
      expect(screen.queryByText(REMINDER_COPY.blockedBody)).toBeNull();
    },
  );

  it('"Not now" hides the card without asking the phone', async () => {
    mockReminders = fakeReminders('ask');
    await render(<ReminderPromptCard hasDoses />);
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.notNow }));
    expect(screen.queryByText(REMINDER_COPY.promptTitle)).toBeNull();
    expect(mockReminders.turnOn).not.toHaveBeenCalled();
  });

  it('shows the busy state while turning on', async () => {
    mockReminders = { ...fakeReminders('ask'), isBusy: true };
    await render(<ReminderPromptCard hasDoses />);
    expect(screen.getByRole('button', { name: REMINDER_COPY.turnOn })).toBeDisabled();
  });

  it('after a refusal, explains and opens the phone settings', async () => {
    mockReminders = fakeReminders('ask', 'blocked');
    const view = await render(<ReminderPromptCard hasDoses />);
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.turnOn }));
    await view.rerender(<ReminderPromptCard hasDoses />);
    expect(screen.getByText(REMINDER_COPY.blockedBody)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.openSettings }));
    expect(Linking.openSettings).toHaveBeenCalledTimes(1);
  });

  it('explains when reminders that were turned on are now blocked by the phone', async () => {
    mockReminders = { ...fakeReminders('blocked'), isWanted: true };
    await render(<ReminderPromptCard hasDoses />);
    expect(screen.getByText(REMINDER_COPY.blockedTitle)).toBeTruthy();
    expect(screen.getByText(REMINDER_COPY.blockedBody)).toBeTruthy();
    expect(screen.getByRole('button', { name: REMINDER_COPY.openSettings })).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.notNow }));
    expect(screen.queryByText(REMINDER_COPY.blockedBody)).toBeNull();
  });

  it('says nothing about a blocked phone whose reminders were never turned on', async () => {
    mockReminders = { ...fakeReminders('blocked'), isWanted: false };
    await render(<ReminderPromptCard hasDoses />);
    expect(screen.queryByText(REMINDER_COPY.blockedTitle)).toBeNull();
    expect(screen.queryByRole('button', { name: REMINDER_COPY.openSettings })).toBeNull();
  });

  it('says nothing about blocked reminders without a scheduled dose', async () => {
    mockReminders = { ...fakeReminders('blocked'), isWanted: true };
    await render(<ReminderPromptCard hasDoses={false} />);
    expect(screen.queryByText(REMINDER_COPY.blockedTitle)).toBeNull();
  });

  it('says how to open settings by hand when they cannot be opened', async () => {
    jest.mocked(Linking.openSettings).mockRejectedValueOnce(new Error('no settings'));
    mockReminders = fakeReminders('ask', 'blocked');
    const view = await render(<ReminderPromptCard hasDoses />);
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.turnOn }));
    await view.rerender(<ReminderPromptCard hasDoses />);
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.openSettings }));
    expect(await screen.findByText(REMINDER_COPY.openSettingsFailed)).toBeTruthy();
  });
});

describe('ReminderPromptCard: the exact alarm card (it-19 D2, F1)', () => {
  beforeEach(() => mockPrefs.stored.clear());

  const onButNotExact = (): UseRemindersResult => ({ ...fakeReminders('on'), isWanted: true, exactAlarms: 'notAllowed' });

  it('shows when reminders are on, exact alarms are not allowed and there are doses', async () => {
    mockReminders = onButNotExact();
    await render(<ReminderPromptCard hasDoses />);
    expect(await screen.findByText(REMINDER_COPY.exactTitle)).toBeTruthy();
    expect(screen.getByText(REMINDER_COPY.exactBody)).toBeTruthy();
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.exactAllow }));
    expect(mockReminders.allowExactAlarms).toHaveBeenCalledTimes(1);
  });

  it.each<[string, Partial<UseRemindersResult>, boolean]>([
    ['exact alarms allowed', { exactAlarms: 'allowed' }, true],
    ['exact alarms unknown', { exactAlarms: 'unknown' }, true],
    ['reminders off', { status: 'off' }, true],
    ['no doses', {}, false],
  ])('shows nothing with %s', async (_name, change, hasDoses) => {
    mockReminders = { ...onButNotExact(), ...change };
    await render(<ReminderPromptCard hasDoses={hasDoses} />);
    await waitFor(() => expect(screen.queryByText(REMINDER_COPY.exactTitle)).toBeNull());
  });

  it('"Not now" hides it and remembers that on this device', async () => {
    const { devicePrefs } = jest.requireMock('@/lib/device-prefs') as { devicePrefs: { write: jest.Mock } };
    mockReminders = onButNotExact();
    await render(<ReminderPromptCard hasDoses />);
    await screen.findByText(REMINDER_COPY.exactTitle);
    await fireEvent.press(screen.getByRole('button', { name: REMINDER_COPY.notNow }));
    expect(screen.queryByText(REMINDER_COPY.exactTitle)).toBeNull();
    expect(devicePrefs.write).toHaveBeenCalledWith('medify.reminders.exactCardHidden', '1');
  });

  it('stays hidden on a device where it was dismissed', async () => {
    mockPrefs.stored.set('medify.reminders.exactCardHidden', '1');
    mockReminders = onButNotExact();
    await render(<ReminderPromptCard hasDoses />);
    await waitFor(() => expect(screen.queryByText(REMINDER_COPY.exactTitle)).toBeNull());
  });
});

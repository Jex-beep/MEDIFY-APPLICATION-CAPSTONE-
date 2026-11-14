import { AccessibilityInfo } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { REMINDER_COPY } from '@/domain/reminder-copy';
import { AccountSection } from '@/features/account/AccountSection';

import { OpenSettingsButton } from './OpenSettingsButton';
import type { ReminderStatus } from './reminder-controller';
import { useReminders, type UseRemindersResult } from './use-reminders';

type ReminderSettingsCardProps = {
  /** Reminders are only for an active account; otherwise this card just says so. */
  isActive: boolean;
};

/**
 * "Dose reminders" on My Account (it-10 D6, D8). The setting is per phone. On the web and in
 * mock mode it explains that reminders are on the phone app; when the phone's settings block
 * notifications it says how to allow them.
 */
export function ReminderSettingsCard({ isActive }: ReminderSettingsCardProps) {
  const reminders = useReminders();
  if (reminders.status === 'checking') return null;
  return (
    <AccountSection title={REMINDER_COPY.settingTitle}>
      <SettingBody reminders={reminders} isActive={isActive} />
      {reminders.lastSyncFailed && reminders.status !== 'unsupported' && isActive && (
        <AppText tone="alertStrong" role="alert">
          {REMINDER_COPY.syncFailed}
        </AppText>
      )}
    </AccountSection>
  );
}

function SettingBody({ reminders, isActive }: { reminders: UseRemindersResult; isActive: boolean }) {
  const { status, isBusy } = reminders;
  if (status === 'unsupported') return <AppText tone="textMuted">{REMINDER_COPY.unsupportedBody}</AppText>;
  if (!isActive) return <AppText tone="textMuted">{REMINDER_COPY.inactiveBody}</AppText>;

  const change = async (isOn: boolean) => {
    if (isBusy) return;
    let next: ReminderStatus = 'off';
    if (isOn) next = await reminders.turnOn();
    else await reminders.turnOff();
    if (next === 'on') AccessibilityInfo.announceForAccessibility(REMINDER_COPY.turnedOn);
    if (next === 'off') AccessibilityInfo.announceForAccessibility(REMINDER_COPY.turnedOff);
  };

  return (
    <>
      <SwitchRow
        label={REMINDER_COPY.settingLabel}
        description={REMINDER_COPY.settingHint}
        isOn={status === 'on'}
        onChange={(isOn) => void change(isOn)}
      />
      {status === 'blocked' ? (
        <NoticeBox tone="late" title={REMINDER_COPY.blockedTitle}>
          {REMINDER_COPY.blockedBody}
        </NoticeBox>
      ) : (
        <AppText tone="textMuted">{REMINDER_COPY.keepOpenNote}</AppText>
      )}
      {status === 'blocked' && <OpenSettingsButton />}
    </>
  );
}

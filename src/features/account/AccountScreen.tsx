import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY, numberChangedText } from '@/domain/account-copy';
import { useAuth } from '@/features/auth/use-auth';
import { ReminderSettingsCard } from '@/features/reminders/ReminderSettingsCard';
import { useLayout } from '@/hooks/use-layout';
import { spacing } from '@/theme';

import { AccountStatusCard } from './AccountStatusCard';
import { DeactivateCard } from './DeactivateCard';
import { DeleteCard } from './DeleteCard';
import { DetailsCard } from './DetailsCard';
import { TextSizeCard } from './TextSizeCard';
import { useAccountDetails } from './use-account-details';

/** As 164: the account page is narrower than the app's other pages. */
const MAX_WIDTH = 720;

type AccountScreenProps = {
  repository?: AccountRepository;
};

/** My Account (164 / 165 / 183): details, deactivation and deletion (it-7 D5). */
export function AccountScreen({ repository = repositories.account }: AccountScreenProps) {
  const { isWide } = useLayout();
  const { profile } = useAuth();
  const [success, setSuccess] = useState<string | null>(null);
  const showSuccess = (message: string) => {
    setSuccess(message);
    AccessibilityInfo.announceForAccessibility(message);
  };
  const details = useAccountDetails(repository, showSuccess);
  const state = profile?.state ?? 'active';
  const reminderCard = profile?.isAdmin ? null : <ReminderSettingsCard isActive={state === 'active'} />;

  return (
    <Screen>
      <View style={styles.column}>
        <AppText variant="title" accessibilityRole="header">
          {isWide ? ACCOUNT_COPY.titleWide : ACCOUNT_COPY.titleMobile}
        </AppText>
        {success && (
          <View role="status" accessibilityLiveRegion="polite">
            <NoticeBox tone="taken">{success}</NoticeBox>
          </View>
        )}
        <DetailsCard
          details={details}
          repository={repository}
          isWide={isWide}
          onPasswordChanged={showSuccess}
          onNumberChanged={(phone) => showSuccess(numberChangedText(phone))}
        />
        {/* it-19 F10: per device, for every account (admins too). */}
        <TextSizeCard />
        {/* An account that is not active: its status comes first, as it explains why reminders are off. */}
        {state === 'active' ? (
          <>
            {reminderCard}
            <DeactivateCard repository={repository} />
          </>
        ) : (
          <>
            <AccountStatusCard />
            {reminderCard}
          </>
        )}
        {state !== 'deletionRequested' && <DeleteCard />}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: spacing.lg },
});

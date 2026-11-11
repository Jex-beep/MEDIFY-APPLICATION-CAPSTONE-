import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { TextField } from '@/components/ui/TextField';
import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY } from '@/domain/account-copy';
import { useAuth } from '@/features/auth/use-auth';
import { formatLocalPhone } from '@/lib/phone';
import { spacing } from '@/theme';

import { AccountSection } from './AccountSection';
import { ChangePasswordDialog } from './ChangePasswordDialog';
import type { useAccountDetails } from './use-account-details';

type DetailsCardProps = {
  details: ReturnType<typeof useAccountDetails>;
  repository: AccountRepository;
  isWide: boolean;
  onPasswordChanged: (message: string) => void;
};

/**
 * "Your details" (164 / 183). [SIGN-OFF] C45: the number is read only (changing it needs SMS
 * verification) and its hint no longer claims SMS reminders.
 */
export function DetailsCard({ details, repository, isWide, onPasswordChanged }: DetailsCardProps) {
  const { profile } = useAuth();
  const [isPasswordOpen, setIsPasswordOpen] = useState(false);
  const phone = profile?.phone ? formatLocalPhone(profile.phone) : '';

  const nameField = (
    <View style={isWide ? styles.column : undefined}>
      <TextField
        label={ACCOUNT_COPY.nameLabel}
        hint={ACCOUNT_COPY.nameHint}
        value={details.name}
        onChangeText={details.setName}
        error={details.errors.name}
        autoComplete="name"
        textContentType="name"
      />
    </View>
  );
  const phoneField = (
    <View style={isWide ? styles.column : undefined}>
      <TextField
        label={ACCOUNT_COPY.phoneLabel}
        hint={ACCOUNT_COPY.phoneHint}
        value={phone}
        onChangeText={() => {}}
        editable={false}
        accessibilityLabel={`${ACCOUNT_COPY.phoneLabel}, ${phone}`}
      />
    </View>
  );
  const emailField = (
    <TextField
      label={ACCOUNT_COPY.emailLabel}
      hint={ACCOUNT_COPY.emailHint}
      value={details.email}
      onChangeText={details.setEmail}
      error={details.errors.email}
      keyboardType="email-address"
      autoComplete="email"
      autoCapitalize="none"
      autoCorrect={false}
      textContentType="emailAddress"
    />
  );
  const passwordRow = (
    <View style={styles.passwordRow}>
      <AppText variant="label">{ACCOUNT_COPY.passwordLabel}</AppText>
      <View style={styles.start}>
        <Button variant="secondary" label="Change password" onPress={() => setIsPasswordOpen(true)} />
      </View>
    </View>
  );

  return (
    <AccountSection title={ACCOUNT_COPY.detailsTitle}>
      {isWide ? (
        <View style={styles.row}>
          {nameField}
          {phoneField}
        </View>
      ) : (
        <>
          {nameField}
          {phoneField}
        </>
      )}
      {isWide ? emailField : passwordRow}
      {isWide ? passwordRow : emailField}
      {details.formError && (
        <AppText tone="alertStrong" role="alert">
          {details.formError}
        </AppText>
      )}
      <View style={isWide ? styles.end : styles.start}>
        <Button label="Save" onPress={details.save} isBusy={details.isBusy} />
      </View>
      {isPasswordOpen && (
        <ChangePasswordDialog
          repository={repository}
          onClose={() => setIsPasswordOpen(false)}
          onChanged={onPasswordChanged}
        />
      )}
    </AccountSection>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.lg },
  column: { flex: 1 },
  passwordRow: { gap: spacing.sm },
  start: { alignSelf: 'flex-start' },
  end: { alignSelf: 'flex-end' },
});

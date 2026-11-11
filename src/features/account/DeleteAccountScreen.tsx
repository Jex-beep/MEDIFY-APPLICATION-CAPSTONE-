import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY } from '@/domain/account-copy';
import { PasswordField } from '@/features/auth/PasswordField';
import { BackLink } from '@/features/companions/BackLink';
import { useLayout } from '@/hooks/use-layout';
import { spacing } from '@/theme';

import { AccountSection } from './AccountSection';
import { useRequestDeletion } from './use-account-actions';

const MAX_WIDTH = 720;

type DeleteAccountScreenProps = {
  repository?: AccountRepository;
};

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/account');
}

/**
 * "Delete your account?" (166 / 183): the page shows only this panel. The password goes only
 * to the auth service (a fresh sign-in), never to an RPC (D4). It lives in this screen's state
 * and is cleared after any error and on leaving.
 */
export function DeleteAccountScreen({ repository = repositories.account }: DeleteAccountScreenProps) {
  const { isWide } = useLayout();
  const form = useRequestDeletion(repository);
  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label={isWide ? ACCOUNT_COPY.titleWide : ACCOUNT_COPY.titleMobile} href="/account" />
        <AccountSection title={ACCOUNT_COPY.deletePageTitle} isDanger>
          <AppText tone="alertStrong">
            {ACCOUNT_COPY.deletePageBody}{' '}
            <AppText variant="bodyStrong" tone="alertStrong">
              {ACCOUNT_COPY.deletePageWarning}
            </AppText>
          </AppText>
          <PasswordField
            label={ACCOUNT_COPY.deletePasswordLabel}
            value={form.password}
            onChangeText={form.setPassword}
            error={form.fieldError}
            onSubmitEditing={form.run}
          />
          {form.formError && (
            <AppText tone="alertStrong" role="alert">
              {form.formError}
            </AppText>
          )}
          <View style={styles.actions}>
            <Button variant="secondary" label="Cancel" onPress={goBack} isDisabled={form.isBusy} />
            <Button variant="danger" label="Request deletion" onPress={form.run} isBusy={form.isBusy} />
          </View>
        </AccountSection>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: MAX_WIDTH, alignSelf: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

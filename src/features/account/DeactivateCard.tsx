import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { AccountRepository } from '@/data/account/account-repository';
import { ACCOUNT_COPY } from '@/domain/account-copy';

import { AccountSection } from './AccountSection';
import { DeactivateDialog } from './DeactivateDialog';
import { useDeactivate } from './use-account-actions';

/** "Deactivate your account" (164 / 183), shown while the account is active. */
export function DeactivateCard({ repository }: { repository: AccountRepository }) {
  const [isOpen, setIsOpen] = useState(false);
  const deactivate = useDeactivate(repository);
  return (
    <AccountSection title={ACCOUNT_COPY.deactivateTitle}>
      <AppText tone="textMuted">{ACCOUNT_COPY.deactivateBody}</AppText>
      <View style={styles.start}>
        <Button
          variant="secondary"
          label="Deactivate"
          onPress={() => {
            deactivate.clearError();
            setIsOpen(true);
          }}
        />
      </View>
      {isOpen && (
        <DeactivateDialog
          isBusy={deactivate.isBusy}
          error={deactivate.error}
          onCancel={() => setIsOpen(false)}
          onConfirm={deactivate.run}
        />
      )}
    </AccountSection>
  );
}

const styles = StyleSheet.create({
  start: { alignSelf: 'flex-start' },
});

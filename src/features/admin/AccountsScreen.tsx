import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { AdminRepository } from '@/data/admin/admin-repository';
import type { Clock } from '@/data/repository';
import { ADMIN_COPY } from '@/domain/admin-format';
import { useLayout } from '@/hooks/use-layout';
import { spacing } from '@/theme';

import { AccountActionDialog, type PendingAction } from './AccountActionDialog';
import { AccountCard } from './AccountCard';
import { AccountFilters } from './AccountFilters';
import { AccountsTable } from './AccountsTable';
import { useAdminAccounts } from './use-admin-accounts';

type AccountsScreenProps = {
  repository?: AdminRepository;
  clock?: Clock;
};

/**
 * Accounts (166). [SIGN-OFF] D6: masked numbers only, no email or health data (NFR-17), and
 * administrator accounts are not listed.
 */
export function AccountsScreen({ repository = repositories.admin, clock = repositories.clock }: AccountsScreenProps) {
  const { isWide } = useLayout();
  const list = useAdminAccounts(repository, clock);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const onAction: (account: PendingAction['account'], action: PendingAction['action']) => void = (account, action) =>
    setPending({ account, action });

  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        {ADMIN_COPY.accountsTitle}
      </AppText>
      <NoticeBox tone="neutral">{ADMIN_COPY.privacyInfo}</NoticeBox>
      <AccountFilters list={list} isWide={isWide} />
      {list.error && (
        <AppText tone="alertStrong" role="alert">
          {list.error}
        </AppText>
      )}
      {!list.error && !list.isLoading && list.rows.length === 0 && (
        <AppText tone="textMuted">{ADMIN_COPY.accountsEmpty}</AppText>
      )}
      {list.rows.length > 0 &&
        (isWide ? (
          <AccountsTable rows={list.rows} onAction={onAction} />
        ) : (
          <View style={styles.cards}>
            {list.rows.map((a) => (
              <AccountCard key={a.id} account={a} onAction={onAction} />
            ))}
          </View>
        ))}
      {list.rows.length > 0 && (
        <View style={styles.footer}>
          <AppText tone="textMuted" role="status" accessibilityLiveRegion="polite">
            {`Showing ${list.rows.length} of ${list.total} accounts`}
          </AppText>
          {list.rows.length < list.total && (
            <Button variant="secondary" label="Show more" onPress={list.showMore} isBusy={list.isLoading} />
          )}
        </View>
      )}
      {pending && (
        <AccountActionDialog
          pending={pending}
          repository={repository}
          onClose={() => setPending(null)}
          onChanged={list.reload}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  cards: { gap: spacing.md },
  footer: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
});

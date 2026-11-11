import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { AdminAccountRow, AdminActionKind } from '@/data/admin/admin-types';
import { actionFor, ADMIN_COPY, formatDayKey } from '@/domain/admin-format';
import { elevation, palette, radii, spacing, touch } from '@/theme';

import { AccountStateChip } from './AccountStateChip';

type ActionProps = {
  account: AdminAccountRow;
  onAction: (account: AdminAccountRow, action: AdminActionKind) => void;
};

/** "Deactivate", "Reactivate", or a dash that says "No action available" (C51). */
export function AccountAction({ account, onAction }: ActionProps) {
  const action = actionFor(account.state);
  if (!action) {
    return (
      <View accessible accessibilityLabel={`${account.displayName}: ${ADMIN_COPY.noAction}`} style={styles.none}>
        <AppText tone="textMuted">–</AppText>
      </View>
    );
  }
  const label = action === 'deactivate' ? 'Deactivate' : 'Reactivate';
  return (
    <Button
      variant="secondary"
      label={label}
      accessibilityLabel={`${label} ${account.displayName}'s account`}
      onPress={() => onAction(account, action)}
    />
  );
}

/** One account on a narrow screen (166 at 390): stacked, never a sideways scroll. */
export function AccountCard({ account, onAction }: ActionProps) {
  return (
    <View style={styles.card}>
      <AppText variant="bodyStrong">{account.displayName}</AppText>
      <AppText tone="textMuted">
        {account.phoneMasked ?? 'No number'} · Registered {formatDayKey(account.registeredOn)}
      </AppText>
      <AccountStateChip account={account} />
      <View style={styles.start}>
        <AccountAction account={account} onAction={onAction} />
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.sm,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  start: { alignSelf: 'flex-start' },
  none: { minHeight: touch.min, justifyContent: 'center', paddingHorizontal: spacing.md },
});

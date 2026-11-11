import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { AdminAccountRow, AdminActionKind } from '@/data/admin/admin-types';
import { formatDayKey } from '@/domain/admin-format';
import { elevation, palette, radii, spacing } from '@/theme';

import { AccountAction } from './AccountCard';
import { AccountStateChip } from './AccountStateChip';

type AccountsTableProps = {
  rows: readonly AdminAccountRow[];
  onAction: (account: AdminAccountRow, action: AdminActionKind) => void;
};

/** The wide account list (166): Name | Mobile number | Status | Registered | action. */
export function AccountsTable({ rows, onAction }: AccountsTableProps) {
  return (
    <View style={styles.table} accessibilityRole="list">
      <View style={[styles.row, styles.head]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <AppText variant="label" tone="textMuted" style={styles.name}>Name</AppText>
        <AppText variant="label" tone="textMuted" style={styles.phone}>Mobile number</AppText>
        <AppText variant="label" tone="textMuted" style={styles.status}>Status</AppText>
        <AppText variant="label" tone="textMuted" style={styles.date}>Registered</AppText>
        <View style={styles.action} />
      </View>
      {rows.map((a) => (
        <View key={a.id} style={[styles.row, styles.line]}>
          <AppText variant="bodyStrong" style={styles.name}>{a.displayName}</AppText>
          <AppText style={styles.phone} accessibilityLabel={`Mobile number ${a.phoneMasked ?? 'none'}`}>
            {a.phoneMasked ?? '–'}
          </AppText>
          <View style={styles.status}>
            <AccountStateChip account={a} />
          </View>
          <AppText style={styles.date} accessibilityLabel={`Registered ${formatDayKey(a.registeredOn)}`}>
            {formatDayKey(a.registeredOn)}
          </AppText>
          <View style={styles.action}>
            <AccountAction account={a} onAction={onAction} />
          </View>
        </View>
      ))}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  table: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  head: { paddingVertical: spacing.sm, backgroundColor: c.surfaceMuted },
  line: { paddingVertical: spacing.sm, borderTopWidth: 1, borderTopColor: c.border },
  name: { flex: 3 },
  phone: { flex: 2 },
  status: { flex: 3 },
  date: { flex: 2 },
  action: { width: 150, alignItems: 'flex-end' },
});

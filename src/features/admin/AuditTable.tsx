import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { AuditRow } from '@/data/admin/admin-types';
import { actionLabel, displayAccountName, displayAdminName, formatAuditTime } from '@/domain/admin-format';
import { elevation, palette, radii, spacing } from '@/theme';

type AuditTableProps = {
  rows: readonly AuditRow[];
  isWide: boolean;
};

function cells(row: AuditRow) {
  return {
    time: formatAuditTime(row.atLocal),
    admin: displayAdminName(row.adminName),
    action: actionLabel(row.action),
    account: displayAccountName(row.accountName),
  };
}

/** The audit rows (167): a table on wide screens, stacked cards on a phone. */
export function AuditTable({ rows, isWide }: AuditTableProps) {
  if (!isWide) {
    return (
      <View style={styles.cards}>
        {rows.map((row) => {
          const c = cells(row);
          return (
            <View key={row.id} style={styles.card} accessible accessibilityLabel={`${c.time}. ${c.admin}. ${c.action}: ${c.account}.`}>
              <AppText variant="bodyStrong">{c.time}</AppText>
              <AppText>{`${c.action}: ${c.account}`}</AppText>
              <AppText tone="textMuted">{`By ${c.admin}`}</AppText>
            </View>
          );
        })}
      </View>
    );
  }
  return (
    <View style={styles.table}>
      <View style={[styles.row, styles.head]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        {['Time', 'Administrator', 'Action', 'Account affected'].map((h) => (
          <AppText key={h} variant="label" tone="textMuted" style={styles.cell}>
            {h}
          </AppText>
        ))}
      </View>
      {rows.map((row) => {
        const c = cells(row);
        return (
          <View key={row.id} style={[styles.row, styles.line]} accessible accessibilityLabel={`${c.time}. ${c.admin}. ${c.action}: ${c.account}.`}>
            <AppText variant="bodyStrong" style={styles.cell}>{c.time}</AppText>
            <AppText style={styles.cell}>{c.admin}</AppText>
            <AppText style={styles.cell}>{c.action}</AppText>
            <AppText style={styles.cell}>{c.account}</AppText>
          </View>
        );
      })}
    </View>
  );
}

const p = palette.light;

const styles = StyleSheet.create({
  table: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.surface,
    boxShadow: elevation.card,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg },
  head: { paddingVertical: spacing.sm, backgroundColor: p.surfaceMuted },
  line: { paddingVertical: spacing.md, borderTopWidth: 1, borderTopColor: p.border },
  cell: { flex: 1 },
  cards: { gap: spacing.md },
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: p.border,
    backgroundColor: p.surface,
    boxShadow: elevation.card,
  },
});

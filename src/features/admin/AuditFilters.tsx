import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChoiceDialog } from '@/components/ui/ChoiceDialog';
import type { AdminActionKind } from '@/data/admin/admin-types';
import { actionLabel, AUDIT_PRESETS, type AuditPreset } from '@/domain/admin-format';
import { shortRangeLabel } from '@/domain/record-range';
import { spacing } from '@/theme';

import type { useAuditLog } from './use-audit-log';

const ALL = 'all';
type ActionChoice = AdminActionKind | typeof ALL;

const ACTION_OPTIONS: readonly { value: ActionChoice; label: string }[] = [
  { value: ALL, label: 'All actions' },
  { value: 'deactivate', label: actionLabel('deactivate') },
  { value: 'reactivate', label: actionLabel('reactivate') },
];

/** The period, administrator and action pickers (167). */
export function AuditFilters({ log }: { log: ReturnType<typeof useAuditLog> }) {
  const [open, setOpen] = useState<'period' | 'admin' | 'action' | null>(null);
  const adminOptions = [{ value: ALL, label: 'All administrators' }, ...log.admins.map((a) => ({ value: a.id, label: a.name }))];
  const periodLabel = shortRangeLabel(log.range, true);
  const adminLabel = adminOptions.find((o) => o.value === (log.filters.adminId ?? ALL))?.label ?? 'All administrators';
  const actionText = ACTION_OPTIONS.find((o) => o.value === (log.filters.action ?? ALL))?.label ?? 'All actions';
  const close = () => setOpen(null);
  const button = (which: NonNullable<typeof open>, name: string, label: string) => (
    <Button variant="secondary" label={`${label} ▾`} accessibilityLabel={`${name}: ${label}`} onPress={() => setOpen(which)} />
  );
  return (
    <View style={styles.bar}>
      {button('period', 'Period', periodLabel)}
      {button('admin', 'Administrator filter', adminLabel)}
      {button('action', 'Action filter', actionText)}
      {open === 'period' && (
        <ChoiceDialog<AuditPreset>
          title="Period"
          options={AUDIT_PRESETS}
          value={log.filters.preset}
          onClose={close}
          onApply={(preset) => log.setFilters({ preset })}
        />
      )}
      {open === 'admin' && (
        <ChoiceDialog<string>
          title="Administrator"
          options={adminOptions}
          value={log.filters.adminId ?? ALL}
          onClose={close}
          onApply={(value) => log.setFilters({ adminId: value === ALL ? null : value })}
        />
      )}
      {open === 'action' && (
        <ChoiceDialog<ActionChoice>
          title="Action"
          options={ACTION_OPTIONS}
          value={log.filters.action ?? ALL}
          onClose={close}
          onApply={(value) => log.setFilters({ action: value === ALL ? null : value })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

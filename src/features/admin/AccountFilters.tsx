import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { Button } from '@/components/ui/Button';
import { ChoiceDialog } from '@/components/ui/ChoiceDialog';
import { TextField } from '@/components/ui/TextField';
import type { AdminAccountState } from '@/data/admin/admin-types';
import { ADMIN_COPY, REGISTERED_PRESETS, STATE_LABELS, type RegisteredPreset } from '@/domain/admin-format';
import { spacing } from '@/theme';

import type { useAdminAccounts } from './use-admin-accounts';

type StateChoice = AdminAccountState | 'all';

const STATE_OPTIONS: readonly { value: StateChoice; label: string }[] = [
  { value: 'all', label: 'All statuses' },
  ...(['active', 'deactivated', 'adminDeactivated', 'deletionRequested'] as const).map((s) => ({
    value: s,
    label: STATE_LABELS[s].label,
  })),
];

/** Search by name and the two filter buttons (166), each opening a picker. */
export function AccountFilters({ list, isWide }: { list: ReturnType<typeof useAdminAccounts>; isWide: boolean }) {
  const [open, setOpen] = useState<'state' | 'registered' | null>(null);
  const stateLabel = STATE_OPTIONS.find((o) => o.value === (list.filters.state ?? 'all'))?.label ?? 'All statuses';
  const registeredLabel = REGISTERED_PRESETS.find((o) => o.value === list.filters.registered)?.label ?? 'Any date';
  const close = () => setOpen(null);
  return (
    <View style={[styles.bar, isWide && styles.wide]}>
      <View style={isWide ? styles.search : undefined}>
        <TextField
          label={ADMIN_COPY.searchLabel}
          value={list.searchText}
          onChangeText={list.setSearchText}
          autoCapitalize="words"
          autoCorrect={false}
          returnKeyType="search"
        />
      </View>
      <View style={styles.buttons}>
        <Button
          variant="secondary"
          label={`${stateLabel} ▾`}
          accessibilityLabel={`Status filter: ${stateLabel}`}
          onPress={() => setOpen('state')}
        />
        <Button
          variant="secondary"
          label={`Registered: ${registeredLabel.toLowerCase()} ▾`}
          accessibilityLabel={`Registered filter: ${registeredLabel}`}
          onPress={() => setOpen('registered')}
        />
      </View>
      {open === 'state' && (
        <ChoiceDialog<StateChoice>
          title="Status"
          options={STATE_OPTIONS}
          value={list.filters.state ?? 'all'}
          onClose={close}
          onApply={(value) => list.setFilters({ state: value === 'all' ? null : value })}
        />
      )}
      {open === 'registered' && (
        <ChoiceDialog<RegisteredPreset>
          title="Registered"
          options={REGISTERED_PRESETS}
          value={list.filters.registered}
          onClose={close}
          onApply={(value) => list.setFilters({ registered: value })}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { gap: spacing.md },
  wide: { flexDirection: 'row', alignItems: 'flex-end' },
  search: { flex: 1 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

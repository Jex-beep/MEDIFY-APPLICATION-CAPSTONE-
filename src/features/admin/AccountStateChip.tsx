import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Chip, type ChipTone } from '@/components/ui/Chip';
import type { AdminAccountRow } from '@/data/admin/admin-types';
import { deletionSubLine, STATE_LABELS, type StateTone } from '@/domain/admin-format';
import { spacing } from '@/theme';

const CHIP_TONE: Readonly<Record<StateTone, ChipTone>> = {
  success: 'taken',
  neutral: 'neutral',
  alert: 'alert',
};

/** The status chip (166): the words carry the meaning, the colour only repeats it. */
export function AccountStateChip({ account }: { account: AdminAccountRow }) {
  const { label, tone } = STATE_LABELS[account.state];
  const sub = account.state === 'deletionRequested' ? deletionSubLine(account.deletionDueOn) : null;
  return (
    <View style={styles.wrap}>
      <Chip label={label} tone={CHIP_TONE[tone]} />
      {sub && <AppText tone="textMuted">{sub}</AppText>}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { alignItems: 'flex-start', gap: spacing.xs },
});

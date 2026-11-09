import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Chip } from '@/components/ui/Chip';
import type { CompanionDose } from '@/data/companion-types';
import { companionDoseChip } from '@/domain/companion-copy';
import { PERIOD_NAMES } from '@/features/today/dose-copy';
import { formatTime, keepUnitTogether } from '@/lib/format';
import { palette, spacing } from '@/theme';

/** "Metformin 500 mg · 8:00 am" with its state chip (164 / 182). Nothing pressable. */
export function CompanionDoseRow({ dose }: { dose: CompanionDose }) {
  const when = dose.timing.kind === 'window' ? PERIOD_NAMES[dose.timing.window] : formatTime(dose.scheduledAt);
  const chip = companionDoseChip(dose);
  return (
    <View style={styles.row}>
      <AppText style={styles.text}>
        {dose.medicationName} {keepUnitTogether(dose.dosage)} · {when}
      </AppText>
      <Chip label={chip.label} tone={chip.tone} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: 1,
    borderBottomColor: palette.light.border,
  },
  text: { flexShrink: 1 },
});

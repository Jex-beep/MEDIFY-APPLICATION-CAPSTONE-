import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Chip } from '@/components/ui/Chip';
import type { CompanionMedicine } from '@/data/companion-types';
import type { Medicine } from '@/data/types';
import { medicineSummary, priorityLabel } from '@/domain/medicine-summary';
import { PRIORITY_TONE, strengthText } from '@/features/medicines/medicine-copy';
import { elevation, palette, radii, spacing } from '@/theme';

const LONG_AGO = new Date(0).toISOString();

/** A one-version Medicine, so the companion card reuses the owner's summary wording. */
function asMedicine(med: CompanionMedicine): Medicine {
  return {
    id: med.id,
    accountId: '',
    name: med.name,
    dosage: med.dosage,
    form: med.form,
    mealRelation: 'none',
    createdAt: LONG_AGO,
    stoppedAt: null,
    versions: [{ id: `${med.id}-current`, effectiveFrom: LONG_AGO, priority: med.priority, regimen: med.regimen }],
  };
}

/** One of the primary user's medicines, as a companion sees it (164 / 182). Nothing pressable. */
export function CompanionMedicineCard({ medicine, now }: { medicine: CompanionMedicine; now: Date }) {
  const asOwn = asMedicine(medicine);
  return (
    <View style={styles.card}>
      <AppText variant="heading">{medicine.name}</AppText>
      <AppText>
        {strengthText(asOwn)} · {medicineSummary(asOwn, now)}
      </AppText>
      <Chip label={priorityLabel(medicine.priority)} tone={PRIORITY_TONE[medicine.priority]} />
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.xs,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
});

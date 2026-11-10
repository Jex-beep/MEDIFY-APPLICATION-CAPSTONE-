import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import type { DayRange } from '@/domain/record-range';
import { elevation, palette, radii, spacing } from '@/theme';

import { SaveRecordForm } from './SaveRecordForm';

type SaveRecordCardProps = {
  context: RecordContext;
  repository: RecordRepository;
  initialRange: DayRange;
};

/** Wide screens (157): the save form inline, at the bottom of Record. */
export function SaveRecordCard({ context, repository, initialRange }: SaveRecordCardProps) {
  return (
    <View style={styles.card}>
      <AppText variant="heading" accessibilityRole="header">
        Save this record
      </AppText>
      <SaveRecordForm key={`${initialRange.from}|${initialRange.to}`} context={context} repository={repository} initialRange={initialRange} />
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    backgroundColor: palette.light.surface,
    boxShadow: elevation.card,
  },
});

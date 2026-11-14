import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { CARD_BODY, CARD_BUTTON, CARD_PRIVACY, CARD_TITLE } from '@/domain/calendar-copy';
import { elevation, palette, radii, spacing } from '@/theme';

type CalendarExportCardProps = {
  isWide: boolean;
  isBusy: boolean;
  isDisabled: boolean;
  errorMessage: string | null;
  onSave: () => void;
};

/** "Add these times to your calendar" (151, 176; FR-43): explains the file, then saves it. */
export function CalendarExportCard({ isWide, isBusy, isDisabled, errorMessage, onSave }: CalendarExportCardProps) {
  return (
    <View style={[styles.card, isWide && styles.wide]}>
      <View style={styles.text}>
        <AppText variant="heading" accessibilityRole="header">
          {CARD_TITLE}
        </AppText>
        <AppText>{CARD_BODY}</AppText>
        <AppText tone="textMuted">{CARD_PRIVACY}</AppText>
      </View>
      <View style={styles.action}>
        <Button
          variant="secondary"
          label={CARD_BUTTON}
          onPress={onSave}
          isBusy={isBusy}
          isDisabled={isDisabled}
        />
        {errorMessage && (
          <AppText tone="alertStrong" variant="bodyStrong" role="alert">
            {errorMessage}
          </AppText>
        )}
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.lg,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  text: { gap: spacing.sm, flexShrink: 1, flexGrow: 1 },
  action: { gap: spacing.sm, alignItems: 'flex-start', flexShrink: 0 },
});

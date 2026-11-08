import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { palette, radii, spacing } from '@/theme';

const SKELETON_ROWS = ['header', 'counters', 'card-1', 'card-2'] as const;

/** Grey placeholder blocks while today's doses load. */
export function TodaySkeleton() {
  return (
    <View
      style={styles.skeleton}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading today’s doses">
      {SKELETON_ROWS.map((row) => (
        <View key={row} style={[styles.block, row === 'header' && styles.short]} />
      ))}
    </View>
  );
}

/** Load failure with a retry button. */
export function TodayError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.error}>
      <AppText variant="bodyStrong" tone="alertStrong" role="alert">
        {message}
      </AppText>
      <Button label="Try again" onPress={onRetry} />
    </View>
  );
}

/** Inline banner for action failures that happen outside a dialog (e.g. Undo). */
export function ActionError({ message }: { message: string }) {
  return (
    <View style={styles.banner}>
      <AppText tone="alertStrong" role="alert" accessibilityLiveRegion="assertive">
        {message}
      </AppText>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  skeleton: { gap: spacing.lg },
  block: { height: 88, borderRadius: radii.md, backgroundColor: c.surfaceMuted },
  short: { height: 56, width: '60%' },
  error: {
    gap: spacing.lg,
    alignItems: 'flex-start',
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: c.alertSoft,
    borderWidth: 1,
    borderColor: c.alertBorder,
  },
  banner: {
    padding: spacing.md,
    borderRadius: radii.md,
    backgroundColor: c.alertSoft,
    borderWidth: 1,
    borderColor: c.alertBorder,
  },
});

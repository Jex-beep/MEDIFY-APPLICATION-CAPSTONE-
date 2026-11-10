import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { OutcomeCounts } from '@/data/record-types';
import { percentText, summarySentence } from '@/domain/record-copy';
import { onTimePercent } from '@/domain/record-outcome';
import { palette, radii, spacing } from '@/theme';

/** The big on-time number (157): "86%", "taken on time", and the sentence it comes from (D7). */
export function SummaryCard({ totals }: { totals: OutcomeCounts }) {
  const percent = onTimePercent(totals);
  const sentence = summarySentence(totals);
  return (
    <View style={styles.card} accessible accessibilityLabel={percent === null ? sentence : `${percent}% taken on time. ${sentence}`}>
      {percent !== null && (
        <>
          <AppText variant="display" tone="takenStrong">
            {percentText(percent)}
          </AppText>
          <AppText variant="bodyStrong" tone="takenStrong">
            taken on time
          </AppText>
        </>
      )}
      <AppText tone="textMuted" style={styles.center}>
        {sentence}
      </AppText>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    gap: spacing.xs,
    padding: spacing.xl,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.takenBorder,
    backgroundColor: c.takenSoft,
  },
  center: { textAlign: 'center' },
});

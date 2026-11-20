import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import type { RecordRepository } from '@/data/repository';
import { MISSED_REPORT_ACTION, MISSED_REPORT_TITLE, missedReportBody } from '@/domain/record-copy';
import { rangeLabel } from '@/domain/record-range';
import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { useMissedReport } from './use-missed-report';

/**
 * "Your weekly missed-dose report is ready" at the top of the person's own Record (it-14 D5,
 * FR-39i, 175 right), in the late tone of 157. Shown while the report is unread and a dose in
 * it is still missed; "See which ones" marks it read and opens Missed doses on that week.
 */
export function MissedReportCard({ repository }: { repository: RecordRepository }) {
  const { report, open } = useMissedReport(repository);
  const motion = useMotion();
  if (!report) return null;

  return (
    <Animated.View entering={motion.fadeIn} style={styles.card}>
      <View style={styles.text}>
        <AppText variant="heading" tone="lateStrong" accessibilityRole="header">
          {MISSED_REPORT_TITLE}
        </AppText>
        <AppText tone="lateStrong">{missedReportBody(report.missedCount)}</AppText>
        <AppText tone="textMuted">{rangeLabel({ from: report.weekStart, to: report.weekEnd })}</AppText>
      </View>
      <View style={styles.actions}>
        <Button label={MISSED_REPORT_ACTION} variant="secondary" onPress={open} />
      </View>
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.lateBorder,
    backgroundColor: c.lateSoft,
  },
  text: { gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
});

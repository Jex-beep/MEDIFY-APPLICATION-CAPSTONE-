import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { TrendBucket, TrendPoint, TrendSeries } from '@/data/record-types';
import { DIRECTION_TEXT, trendText } from '@/domain/record-copy';
import { onTimePercent } from '@/domain/record-outcome';
import { fillBuckets, trendDirection, type TrendDirection } from '@/domain/record-patterns';
import type { DayRange } from '@/domain/record-range';
import { palette, radii, spacing, type ColorName } from '@/theme';

const BAR_HEIGHT = spacing.xxxl;
const TONES: Readonly<Record<TrendDirection, ColorName>> = {
  rising: 'takenStrong',
  falling: 'alertStrong',
  steady: 'textMuted',
  notEnough: 'textMuted',
};

/** Column mini-bars (no SVG, [SIGN-OFF]); the text line carries the same values. */
function Columns({ points }: { points: readonly TrendPoint[] }) {
  return (
    <View style={styles.columns} aria-hidden importantForAccessibility="no-hide-descendants">
      {points.map((p) => {
        const pct = onTimePercent(p);
        return (
          <View key={p.start} style={styles.slot}>
            {pct === null ? (
              <View style={styles.none} />
            ) : (
              <View style={[styles.bar, { height: Math.max(2, (BAR_HEIGHT * pct) / 100) }]} />
            )}
          </View>
        );
      })}
    </View>
  );
}

type TrendCardProps = {
  series: readonly TrendSeries[];
  range: DayRange;
  bucket: TrendBucket;
};

/** Trend by medicine (159, 180): direction, columns, and "Jul 78% · Aug 84% · Sep 87%". */
export function TrendCard({ series, range, bucket }: TrendCardProps) {
  if (series.length === 0) return <AppText tone="textMuted">No doses were due in this period yet.</AppText>;
  return (
    <View style={styles.list}>
      {series.map((s) => {
        const points = fillBuckets(s.points, range, bucket);
        const direction = trendDirection(points);
        const text = trendText(points, bucket);
        return (
          <View key={s.medicationId} style={styles.item} accessible accessibilityLabel={`${s.name}: ${DIRECTION_TEXT[direction]}. ${text}`}>
            <View style={styles.header}>
              <AppText variant="bodyStrong" style={styles.flex}>{s.name}</AppText>
              <AppText variant="label" tone={TONES[direction]}>{DIRECTION_TEXT[direction]}</AppText>
            </View>
            <Columns points={points} />
            <AppText tone="textMuted">{text}</AppText>
          </View>
        );
      })}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  list: { gap: spacing.lg },
  item: { gap: spacing.sm },
  header: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  flex: { flex: 1 },
  columns: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.xs, height: BAR_HEIGHT },
  slot: { flex: 1, justifyContent: 'flex-end', height: BAR_HEIGHT },
  bar: { borderTopLeftRadius: radii.sm, borderTopRightRadius: radii.sm, backgroundColor: c.takenStrong },
  none: { height: 2, backgroundColor: c.border },
});

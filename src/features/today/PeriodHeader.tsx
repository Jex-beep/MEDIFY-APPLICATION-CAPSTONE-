import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Chip } from '@/components/ui/Chip';
import { CountBadge } from '@/components/ui/CountBadge';
import { mealCounts, type PeriodView } from '@/domain/today';
import { spacing } from '@/theme';

import { mealCountLabel, PERIOD_NAMES } from './dose-copy';

type PeriodHeaderProps = {
  period: PeriodView;
  /** Collapsed sections also show meal chips such as "2 after a meal" (171). */
  isCollapsed?: boolean;
};

/** Part-of-day name, its window and a count badge. */
export function PeriodHeader({ period, isCollapsed = false }: PeriodHeaderProps) {
  const name = PERIOD_NAMES[period.period];
  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        <View style={styles.text}>
          <AppText variant="heading" accessibilityRole="header">
            {name}
          </AppText>
          <AppText tone="textMuted">{period.windowLabel}</AppText>
        </View>
        <CountBadge
          count={period.total}
          accessibilityLabel={`${period.total} ${period.total === 1 ? 'dose' : 'doses'}`}
        />
      </View>
      {isCollapsed && (
        <View style={styles.chips}>
          {mealCounts(period).map(({ meal, count }) => (
            <Chip key={meal} label={mealCountLabel(meal, count)} tone="taken" />
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  text: { flexShrink: 1 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

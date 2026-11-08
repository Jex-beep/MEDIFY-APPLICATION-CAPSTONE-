import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import type { PeriodView, TodayFilter } from '@/domain/today';
import { spacing } from '@/theme';

import type { DoseActions } from './dose-actions';
import { PERIOD_NAMES, windowRange } from './dose-copy';
import { DoseCard } from './DoseCard';
import { MealGroup } from './MealGroup';

type DoseListProps = {
  periods: PeriodView[];
  filter: TodayFilter;
  actions: DoseActions;
};

function countSuffix(period: PeriodView, filter: TodayFilter): string {
  if (filter === 'toTake') return `${period.toTakeCount} due`;
  if (filter === 'taken') return `${period.total} taken`;
  return `${period.total} not confirmed`;
}

/** Single column of detailed cards (149, 150, 170). */
export function DoseList({ periods, filter, actions }: DoseListProps) {
  return (
    <View style={styles.list}>
      {periods.map((period) => (
        <View key={period.period} style={styles.period}>
          <AppText variant="bodyStrong" accessibilityRole="header">
            {PERIOD_NAMES[period.period]} · {windowRange(period.period)} ·{' '}
            {countSuffix(period, filter)}
          </AppText>
          {period.mealGroups.map((group) => (
            <MealGroup key={group.meal} label={group.label} count={group.doses.length}>
              {group.doses.map((dose) => (
                <DoseCard key={dose.id} dose={dose} actions={actions} />
              ))}
            </MealGroup>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.xl },
  period: { gap: spacing.md },
});

import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { PressableScale } from '@/components/ui/PressableScale';
import type { PeriodOfDay } from '@/data/types';
import type { PeriodView } from '@/domain/today';
import { elevation, palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import type { DoseActions } from './dose-actions';
import { PERIOD_NAMES } from './dose-copy';
import { DoseCardCompact } from './DoseCardCompact';
import { MealGroup } from './MealGroup';
import { PeriodHeader } from './PeriodHeader';

type DoseOverviewProps = {
  periods: PeriodView[];
  actions: DoseActions;
};

function PeriodGroups({ period, actions }: { period: PeriodView; actions: DoseActions }) {
  return (
    <View style={styles.groups}>
      {period.mealGroups.map((group) => (
        <MealGroup key={group.meal} label={group.label} count={group.doses.length}>
          {group.doses.map((dose) => (
            <DoseCardCompact key={dose.id} dose={dose} actions={actions} />
          ))}
        </MealGroup>
      ))}
    </View>
  );
}

function PeriodSection({
  period,
  actions,
  isExpanded,
  onToggle,
}: {
  period: PeriodView;
  actions: DoseActions;
  isExpanded: boolean;
  onToggle: () => void;
}) {
  const motion = useMotion();
  const name = PERIOD_NAMES[period.period];
  return (
    <View style={[styles.section, !isExpanded && styles.sectionCollapsed]}>
      <PressableScale
        accessibilityRole="button"
        accessibilityLabel={`${name}, ${period.total} doses. ${isExpanded ? 'Hide' : 'Show'} doses.`}
        accessibilityState={{ expanded: isExpanded }}
        onPress={onToggle}
        style={styles.sectionHeader}>
        <PeriodHeader period={period} isCollapsed={!isExpanded} />
      </PressableScale>
      {isExpanded && (
        // Content fades in; the height is not animated (D4).
        <Animated.View entering={motion.fadeIn}>
          <PeriodGroups period={period} actions={actions} />
        </Animated.View>
      )}
    </View>
  );
}

/**
 * Overview of several parts of the day with compact cards (D4).
 * Wide: three columns (148). Mobile: collapsible sections, the first one open (171).
 */
export function DoseOverview({ periods, actions }: DoseOverviewProps) {
  const firstToTake = periods.find((p) => p.toTakeCount > 0)?.period;
  const [expanded, setExpanded] = useState<readonly PeriodOfDay[]>(() =>
    firstToTake ? [firstToTake] : [],
  );

  if (actions.isWide) {
    return (
      <View style={styles.columns}>
        {periods.map((period) => (
          <View key={period.period} style={styles.column}>
            <PeriodHeader period={period} />
            <PeriodGroups period={period} actions={actions} />
          </View>
        ))}
      </View>
    );
  }

  const toggle = (period: PeriodOfDay) =>
    setExpanded((prev) =>
      prev.includes(period) ? prev.filter((p) => p !== period) : [...prev, period],
    );

  return (
    <View style={styles.sections}>
      {periods.map((period) => (
        <PeriodSection
          key={period.period}
          period={period}
          actions={actions}
          isExpanded={expanded.includes(period.period)}
          onToggle={() => toggle(period.period)}
        />
      ))}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  columns: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.lg },
  column: {
    flex: 1,
    minWidth: 0,
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  groups: { gap: spacing.lg },
  sections: { gap: spacing.md },
  section: { gap: spacing.md },
  sectionCollapsed: {
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  sectionHeader: { padding: spacing.md, borderRadius: radii.lg },
});

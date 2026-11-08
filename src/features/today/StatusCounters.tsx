import { StyleSheet, View } from 'react-native';

import type { TodayCounts, TodayFilter } from '@/domain/today';
import { palette, radii, spacing } from '@/theme';

import { CounterPill, type CounterTone } from './CounterPill';

type StatusCountersProps = {
  counts: TodayCounts;
  filter: TodayFilter;
  isWide: boolean;
  onChange: (filter: TodayFilter) => void;
};

interface CounterDef {
  filter: TodayFilter;
  tone: CounterTone;
  label: string;
  wideLabel: string;
  spoken: string;
}

const COUNTERS: readonly CounterDef[] = [
  {
    filter: 'toTake',
    tone: 'toTake',
    label: 'Still to take',
    wideLabel: 'Still to take',
    spoken: 'still to take',
  },
  { filter: 'taken', tone: 'taken', label: 'Taken', wideLabel: 'Medicines Taken', spoken: 'taken' },
  {
    filter: 'notConfirmed',
    tone: 'alert',
    label: 'Not confirmed',
    wideLabel: 'Not confirmed',
    spoken: 'not confirmed',
  },
];

/** Three counters that double as the filter (148 wide bar, 170/171 mobile pills). */
export function StatusCounters({ counts, filter, isWide, onChange }: StatusCountersProps) {
  return (
    <View style={[styles.row, isWide && styles.bar]}>
      {COUNTERS.map((def) => (
        <CounterPill
          key={def.filter}
          count={counts[def.filter]}
          label={isWide ? def.wideLabel : def.label}
          spokenLabel={def.spoken}
          tone={def.tone}
          isSelected={filter === def.filter}
          isWide={isWide}
          onPress={() => onChange(def.filter)}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: spacing.sm },
  bar: {
    width: '100%',
    gap: 0,
    padding: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: palette.light.border,
    backgroundColor: palette.light.surface,
  },
});

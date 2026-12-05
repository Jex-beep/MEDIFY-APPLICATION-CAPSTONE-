import { useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';

import { ChoiceDialog } from '@/components/ui/ChoiceDialog';
import { Button } from '@/components/ui/Button';
import { DateField } from '@/components/ui/DateField';
import { TextField } from '@/components/ui/TextField';
import type { HistoryOutcome, HistorySort, RecordMedicine } from '@/data/record-types';
import { boundsAround, RECORD_DAY_BOUNDS, setFrom, setTo, type RangeEdit } from '@/domain/date-range-input';
import { HISTORY_OUTCOME_LABELS } from '@/domain/record-copy';
import { shortRangeLabel, validateRange, type DayRange } from '@/domain/record-range';
import { fromDayKey } from '@/lib/dates';
import { spacing } from '@/theme';

import type { DatePreset, useHistory } from './use-history';

type Which = 'medicine' | 'status' | 'dates' | 'sort';

const ALL = 'all';
const STATUS_OPTIONS = [
  { value: ALL, label: 'All statuses' },
  // "As needed" lists the as-needed intakes, which are only ever shown here (it-9 D6).
  ...(['onTime', 'late', 'skipped', 'notConfirmed', 'asNeeded'] as const).map((o) => ({
    value: o,
    label: HISTORY_OUTCOME_LABELS[o],
  })),
];
const DATE_OPTIONS: readonly { value: DatePreset; label: string }[] = [
  { value: 'thisWeek', label: 'This week' },
  { value: 'lastWeek', label: 'Last week' },
  { value: 'thisMonth', label: 'This month' },
  { value: 'lastMonth', label: 'Last month' },
  { value: 'last3Months', label: 'Last 3 months' },
  { value: 'custom', label: 'Choose dates' },
];
const SORT_OPTIONS: readonly { value: HistorySort; label: string }[] = [
  { value: 'dateDesc', label: 'Date, newest first' },
  { value: 'dateAsc', label: 'Date, oldest first' },
  { value: 'medicine', label: 'Medicine A–Z' },
  { value: 'status', label: 'Status' },
];

type HistoryFiltersProps = {
  history: ReturnType<typeof useHistory>;
  medicines: readonly RecordMedicine[];
  today: string;
};

function medicineOptions(medicines: readonly RecordMedicine[]) {
  return [
    { value: ALL, label: 'All medicines' },
    ...medicines.map((m) => ({ value: m.id, label: `${m.name}${m.isStopped ? ' (stopped)' : ''}` })),
  ];
}

/** Search and the four filter buttons (158), each opening a picker. */
export function HistoryFilters({ history, medicines, today }: HistoryFiltersProps) {
  const [open, setOpen] = useState<Which | null>(null);
  const [draft, setDraft] = useState<DayRange>(history.filters.custom);
  const [dateError, setDateError] = useState<string | null>(null);
  const { filters, setFilters } = history;
  const meds = medicineOptions(medicines);
  const medLabel = meds.find((m) => m.value === (filters.medicationId ?? ALL))?.label ?? 'All medicines';
  const statusLabel = filters.outcome ? HISTORY_OUTCOME_LABELS[filters.outcome] : 'All statuses';
  const dateLabel = shortRangeLabel(history.range, true);
  const sortLabel = SORT_OPTIONS.find((s) => s.value === filters.sort)?.label ?? '';
  const close = () => setOpen(null);
  const todayDate = fromDayKey(today);
  // it-19 D7: "To" follows a later "From" and is never before it.
  const bounds = boundsAround(today, RECORD_DAY_BOUNDS);
  const editDraft = ({ range, announcement }: RangeEdit) => {
    setDraft(range);
    if (announcement) AccessibilityInfo.announceForAccessibility(announcement);
  };

  const filterButton = (which: Which, name: string, label: string) => (
    <Button
      label={`${label} ▾`}
      variant="secondary"
      accessibilityLabel={`${name}: ${label}`}
      onPress={() => {
        setDraft(filters.preset === 'custom' ? filters.custom : history.range);
        setDateError(null);
        setOpen(which);
      }}
    />
  );

  const applyDates = (preset: DatePreset) => {
    if (preset !== 'custom') return void setFilters({ preset });
    const check = validateRange(draft, today);
    if (!check.ok) {
      setDateError(check.error);
      return false;
    }
    setFilters({ preset, custom: draft });
  };

  return (
    <View style={styles.wrap}>
      <TextField label="Search by medicine" value={history.searchText} onChangeText={history.setSearchText} autoCorrect={false} />
      <View style={styles.buttons}>
        {filterButton('medicine', 'Medicine filter', medLabel)}
        {filterButton('status', 'Status filter', statusLabel)}
        {filterButton('dates', 'Dates', dateLabel)}
        {filterButton('sort', 'Sort', `Sort: ${sortLabel}`)}
      </View>
      {open === 'medicine' && (
        <ChoiceDialog title="Medicine" options={meds} value={filters.medicationId ?? ALL} onClose={close}
          onApply={(v) => setFilters({ medicationId: v === ALL ? null : v })} />
      )}
      {open === 'status' && (
        <ChoiceDialog<string> title="Status" options={STATUS_OPTIONS} value={filters.outcome ?? ALL} onClose={close}
          onApply={(v) => setFilters({ outcome: v === ALL ? null : (v as HistoryOutcome) })} />
      )}
      {open === 'sort' && (
        <ChoiceDialog title="Sort" options={SORT_OPTIONS} value={filters.sort} onClose={close}
          onApply={(v) => setFilters({ sort: v })} />
      )}
      {open === 'dates' && (
        <ChoiceDialog
          title="Dates"
          options={DATE_OPTIONS}
          value={filters.preset}
          onClose={close}
          onApply={applyDates}
          extra={(selected) =>
            selected === 'custom' && (
              <View style={styles.custom}>
                <DateField label="From" value={draft.from} today={todayDate} minDays={RECORD_DAY_BOUNDS.minDays}
                  maxDays={RECORD_DAY_BOUNDS.maxDays} onChange={(day) => editDraft(setFrom(draft, day, bounds))}
                  error={dateError} />
                <DateField label="To" value={draft.to} today={todayDate} minDays={RECORD_DAY_BOUNDS.minDays}
                  maxDays={RECORD_DAY_BOUNDS.maxDays} minValue={draft.from}
                  onChange={(day) => editDraft(setTo(draft, day, bounds))} />
              </View>
            )
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  custom: { gap: spacing.md, marginTop: spacing.md },
});

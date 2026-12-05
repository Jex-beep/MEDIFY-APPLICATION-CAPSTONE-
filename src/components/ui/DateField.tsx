import { useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { clampDay, DEFAULT_DAY_BOUNDS, type DayBounds } from '@/domain/date-range-input';
import { fromDayKey, isValidDayKey, toDayKey } from '@/lib/dates';
import { formatLongDate } from '@/lib/format';

import { dateFieldBounds, type DateFieldProps } from './date-field-bounds';
import { NativeDateTimePicker } from './NativeDateTimePicker';
import { PickerField } from './PickerField';

export type { DateFieldProps } from './date-field-bounds';

const CALENDAR = { ios: 'calendar', android: 'calendar_today', web: 'calendar_today' } as const;

/**
 * A day chosen on a calendar (it-19 F7): pressing the field opens the phone's calendar, limited
 * to the allowed days (and to `minValue`, so "To" can never be before "From").
 */
export function DateField({
  label,
  value,
  onChange,
  today,
  error,
  minDays = DEFAULT_DAY_BOUNDS.minDays,
  maxDays = DEFAULT_DAY_BOUNDS.maxDays,
  minValue,
}: DateFieldProps) {
  const [isOpen, setIsOpen] = useState(false);
  const bounds: DayBounds = dateFieldBounds(today, minDays, maxDays, minValue);
  const date = isValidDayKey(value) ? fromDayKey(value) : today;
  const pick = (picked: Date) => {
    const key = clampDay(toDayKey(picked), bounds);
    if (!key || key === value) return;
    onChange(key);
    AccessibilityInfo.announceForAccessibility(`${label}: ${formatLongDate(fromDayKey(key))}`);
  };
  return (
    <PickerField
      label={label}
      error={error}
      valueText={isValidDayKey(value) ? formatLongDate(date) : 'Choose a day'}
      icon={CALENDAR}
      accessibilityHint="Opens a calendar to choose the day"
      onOpen={() => setIsOpen(true)}>
      {isOpen && (
        <NativeDateTimePicker
          mode="date"
          value={date}
          minimumDate={fromDayKey(bounds.min)}
          maximumDate={fromDayKey(bounds.max)}
          onPick={pick}
          onClose={() => setIsOpen(false)}
        />
      )}
    </PickerField>
  );
}

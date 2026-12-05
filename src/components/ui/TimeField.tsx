import { useState, type Ref } from 'react';
import type { HostInstance } from 'react-native';

import { timeText } from '@/domain/medicine-draft';
import { parseTimeInput } from '@/lib/time-input';

import { NativeDateTimePicker } from './NativeDateTimePicker';
import { PickerField } from './PickerField';

export type TimeFieldProps = {
  label: string;
  /** The time as the form keeps it, e.g. "8:00 pm". */
  value: string;
  onChangeText: (text: string) => void;
  hint?: string;
  error?: string | null;
  ref?: Ref<HostInstance>;
};

const DEFAULT_TIME = '08:00';
const CLOCK = { ios: 'clock', android: 'schedule', web: 'schedule' } as const;

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

/** Today at "HH:mm", local time: what the clock opens on. */
function dateAt(hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  const date = new Date();
  date.setHours(h, m, 0, 0);
  return date;
}

/**
 * A time chosen on a clock, never typed (it-19 F6): pressing the field opens the phone's
 * 12-hour clock with AM/PM, so a time can no longer be saved as am by mistake.
 */
export function TimeField({ label, value, onChangeText, hint, error, ref }: TimeFieldProps) {
  const [isOpen, setIsOpen] = useState(false);
  const parsed = parseTimeInput(value);
  return (
    <PickerField
      ref={ref}
      label={label}
      hint={hint}
      error={error}
      valueText={parsed ? timeText(parsed) : value || 'Choose a time'}
      icon={CLOCK}
      accessibilityHint="Opens a clock to choose the time"
      onOpen={() => setIsOpen(true)}>
      {isOpen && (
        <NativeDateTimePicker
          mode="time"
          value={dateAt(parsed ?? DEFAULT_TIME)}
          onPick={(date) => onChangeText(timeText(`${pad(date.getHours())}:${pad(date.getMinutes())}`))}
          onClose={() => setIsOpen(false)}
        />
      )}
    </PickerField>
  );
}

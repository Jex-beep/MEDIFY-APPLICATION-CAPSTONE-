import { useState, type Ref } from 'react';
import { StyleSheet, View, type TextInputInstance } from 'react-native';

import { timeText } from '@/domain/medicine-draft';
import { fromClockParts, parseTimeInput, toClockParts, type ClockParts } from '@/lib/time-input';
import { spacing } from '@/theme';

import { AppText } from './AppText';
import { FieldError } from './FieldError';
import { SegmentedControl } from './SegmentedControl';
import { TextField } from './TextField';
import type { TimeFieldProps } from './TimeField';

type Period = ClockParts['period'];
type Parts = { hour: string; minute: string; period: Period };

const PERIODS = [
  { value: 'am', label: 'AM' },
  { value: 'pm', label: 'PM' },
] as const;

function partsOf(value: string): Parts {
  const hhmm = parseTimeInput(value);
  const parts = hhmm ? toClockParts(hhmm) : null;
  if (!parts) return { hour: '', minute: '', period: 'am' };
  return { hour: String(parts.hour12), minute: String(parts.minute).padStart(2, '0'), period: parts.period };
}

/** What the form receives: the tidy time when the parts are valid, otherwise the parts as typed. */
function textOf({ hour, minute, period }: Parts): string {
  const isNumber = (s: string) => /^\d{1,2}$/.test(s);
  const hhmm =
    isNumber(hour) && isNumber(minute)
      ? fromClockParts({ hour12: Number(hour), minute: Number(minute), period })
      : null;
  return hhmm ? timeText(hhmm) : `${hour}:${minute} ${period}`;
}

/**
 * The web has no clock picker (it-19 D6): hour and minute fields and an AM/PM choice, which
 * always has a value, so a time can never be missing its am or pm.
 */
export function TimeField({ label, value, onChangeText, hint, error, ref }: TimeFieldProps) {
  const [parts, setParts] = useState<Parts>(() => partsOf(value));
  const [seen, setSeen] = useState(value);
  // A new value from the form (not one this field sent) resets the parts, during render.
  if (value !== seen) {
    setSeen(value);
    if (value !== textOf(parts)) setParts(partsOf(value));
  }
  const change = (next: Partial<Parts>) => {
    const merged = { ...parts, ...next };
    setParts(merged);
    onChangeText(textOf(merged));
  };
  return (
    <View style={styles.field} role="group" aria-label={label}>
      <AppText variant="label">{label}</AppText>
      {hint && <AppText tone="textMuted">{hint}</AppText>}
      <View style={styles.row}>
        <View style={styles.part}>
          <TextField
            // The form focuses the hour after an error; a text input is a host instance too.
            ref={ref as Ref<TextInputInstance>}
            label="Hour"
            accessibilityLabel={`${label}, hour`}
            value={parts.hour}
            onChangeText={(hour) => change({ hour: hour.replace(/\D/g, '').slice(0, 2) })}
            inputMode="numeric"
            placeholder="8"
            isInvalid={Boolean(error)}
          />
        </View>
        <View style={styles.part}>
          <TextField
            label="Minute"
            accessibilityLabel={`${label}, minute`}
            value={parts.minute}
            onChangeText={(minute) => change({ minute: minute.replace(/\D/g, '').slice(0, 2) })}
            onBlur={() => {
              if (/^\d$/.test(parts.minute)) change({ minute: parts.minute.padStart(2, '0') });
            }}
            inputMode="numeric"
            placeholder="00"
            isInvalid={Boolean(error)}
          />
        </View>
      </View>
      <SegmentedControl label={`${label}, AM or PM`} options={PERIODS} value={parts.period}
        onChange={(period) => change({ period })} />
      {error && <FieldError message={error} />}
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: spacing.sm },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  part: { flexGrow: 1, flexBasis: 120 },
});

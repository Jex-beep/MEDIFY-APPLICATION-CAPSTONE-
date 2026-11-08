import { SymbolView } from 'expo-symbols';
import type { Ref } from 'react';
import type { TextInputInstance } from 'react-native';

import { timeText } from '@/domain/medicine-draft';
import { parseTimeInput } from '@/lib/time-input';
import { palette } from '@/theme';

import { TextField } from './TextField';

type TimeFieldProps = {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  hint?: string;
  error?: string | null;
  ref?: Ref<TextInputInstance>;
};

const ICON_SIZE = 20;

/**
 * Time typed as text ("8am", "8:30 pm", "20:00"); tidied to "8:00 pm" when the field loses
 * focus (D7). Invalid text is left as typed so the form can explain the problem.
 */
export function TimeField({ label, value, onChangeText, hint, error, ref }: TimeFieldProps) {
  return (
    <TextField
      ref={ref}
      label={label}
      hint={hint}
      error={error}
      value={value}
      onChangeText={onChangeText}
      placeholder="8:00 am"
      autoCapitalize="none"
      onBlur={() => {
        const parsed = parseTimeInput(value);
        if (parsed && timeText(parsed) !== value) onChangeText(timeText(parsed));
      }}
      trailing={
        <SymbolView
          name={{ ios: 'clock', android: 'schedule', web: 'schedule' }}
          size={ICON_SIZE}
          tintColor={palette.light.textMuted}
          fallback={null}
        />
      }
    />
  );
}

import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';
import { TimeField } from '@/components/ui/TimeField';
import type { IntervalHours } from '@/data/types';
import { intervalPreview } from '@/domain/medicine-draft';
import { spacing } from '@/theme';

import type { StepProps } from './step-props';

type HoursValue = '4' | '6' | '8';

const HOUR_OPTIONS: readonly RadioOption<HoursValue>[] = [
  { value: '4', label: 'Every 4 hours' },
  { value: '6', label: 'Every 6 hours' },
  { value: '8', label: 'Every 8 hours' },
];

/** Every few hours (155, 178): the gap and the first dose; the day's times are previewed. */
export function IntervalEditor({ draft, errors, dispatch, fieldRef }: StepProps) {
  const preview = intervalPreview(draft.intervalHours, draft.firstDose);
  return (
    <View style={styles.editor}>
      <RadioGroup
        label="Hours between doses"
        options={HOUR_OPTIONS}
        value={String(draft.intervalHours) as HoursValue}
        onChange={(value) =>
          dispatch({
            type: 'setField',
            field: 'intervalHours',
            value: Number(value) as IntervalHours,
          })
        }
      />
      <TimeField
        ref={fieldRef('firstDose')}
        label="First dose"
        value={draft.firstDose}
        error={errors.firstDose}
        onChangeText={(value) => dispatch({ type: 'setField', field: 'firstDose', value })}
      />
      {preview && (
        <AppText tone="textMuted" accessibilityLiveRegion="polite">
          {preview}
        </AppText>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { gap: spacing.lg },
});

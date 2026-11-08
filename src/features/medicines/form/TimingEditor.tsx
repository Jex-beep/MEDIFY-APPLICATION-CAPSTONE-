import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { CheckboxRow } from '@/components/ui/CheckboxRow';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';
import { TimeField } from '@/components/ui/TimeField';
import type { PeriodOfDay } from '@/data/types';
import { PERIOD_ORDER } from '@/domain/dose-rules';
import type { TimingKind } from '@/domain/medicine-draft';
import { MAX_TIMES } from '@/domain/medicine-validation';
import { PERIOD_NAMES, windowRange } from '@/features/today/dose-copy';
import { spacing } from '@/theme';

import type { StepProps } from './step-props';

const TIMING_OPTIONS: readonly RadioOption<TimingKind>[] = [
  { value: 'fixed', label: 'At a fixed time' },
  { value: 'window', label: 'Within a time window', description: 'Morning, afternoon or evening.' },
];

function Windows({ draft, errors, dispatch, fieldRef }: StepProps) {
  return (
    <View style={styles.group}>
      <AppText variant="label">Time window</AppText>
      {PERIOD_ORDER.map((period: PeriodOfDay, i) => (
        <CheckboxRow
          key={period}
          ref={i === 0 ? fieldRef('windows') : undefined}
          label={PERIOD_NAMES[period]}
          description={windowRange(period)}
          isChecked={draft.windows.includes(period)}
          onChange={() => dispatch({ type: 'toggleWindow', window: period })}
        />
      ))}
      {errors.windows && (
        <AppText tone="alertStrong" variant="bodyStrong">
          {errors.windows}
        </AppText>
      )}
    </View>
  );
}

function Times({ draft, errors, dispatch, fieldRef }: StepProps) {
  const isMany = draft.times.length > 1;
  return (
    <View style={styles.group}>
      {draft.times.map((time, i) => (
        <View key={time.key} style={styles.time}>
          <TimeField
            ref={fieldRef(`time.${i}`)}
            label={isMany ? `Time ${i + 1}` : 'Time'}
            value={time.text}
            error={errors[`time.${i}`]}
            onChangeText={(text) => dispatch({ type: 'setTime', key: time.key, text })}
          />
          {isMany && (
            <View style={styles.remove}>
              <Button
                variant="ghost"
                label="Remove"
                accessibilityLabel={`Remove time ${i + 1}`}
                onPress={() => dispatch({ type: 'removeTime', key: time.key })}
              />
            </View>
          )}
        </View>
      ))}
      {errors.times && (
        <AppText tone="alertStrong" variant="bodyStrong">
          {errors.times}
        </AppText>
      )}
      {draft.times.length < MAX_TIMES && (
        <View style={styles.add}>
          <Button
            variant="secondary"
            label="+ Add a time"
            accessibilityLabel="Add a time"
            onPress={() => dispatch({ type: 'addTime' })}
          />
        </View>
      )}
    </View>
  );
}

/** "When in the day": fixed times or parts of the day (153, 177). */
export function TimingEditor(props: StepProps) {
  const { draft, dispatch } = props;
  return (
    <View style={styles.editor}>
      <RadioGroup
        label="When in the day"
        options={TIMING_OPTIONS}
        value={draft.timingKind}
        onChange={(value) => dispatch({ type: 'setField', field: 'timingKind', value })}
      />
      {draft.timingKind === 'window' ? <Windows {...props} /> : <Times {...props} />}
    </View>
  );
}

const styles = StyleSheet.create({
  editor: { gap: spacing.lg },
  group: { gap: spacing.sm },
  time: { gap: spacing.xs },
  remove: { alignSelf: 'flex-end' },
  add: { alignSelf: 'flex-start' },
});

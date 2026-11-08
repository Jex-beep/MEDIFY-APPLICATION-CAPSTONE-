import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { DateStepper } from '@/components/ui/DateStepper';
import { TextField } from '@/components/ui/TextField';
import { taperRanges } from '@/domain/medicine-draft';
import { MAX_STEPS } from '@/domain/medicine-validation';
import { formatDayMonth, formatShortDate, fromDayKey } from '@/lib/dates';
import { palette, radii, spacing } from '@/theme';

import type { StepProps } from './step-props';
import { TimingEditor } from './TimingEditor';

/** Reducing dose (154, 177): amount and number of days per step, from one start date (D7). */
export function TaperStepsEditor(props: StepProps) {
  const { draft, errors, dispatch, fieldRef, today } = props;
  const ranges = taperRanges(draft.taperStart, draft.steps);
  const isMany = draft.steps.length > 1;
  return (
    <View style={styles.editor}>
      <View style={styles.intro}>
        <AppText variant="label">Steps</AppText>
        <AppText tone="textMuted">
          Each step has its own dose and dates. Doses follow the times you set below.
        </AppText>
      </View>
      <DateStepper
        label="First step starts"
        value={draft.taperStart}
        today={today}
        error={errors.startDate}
        onChange={(value) => dispatch({ type: 'setField', field: 'taperStart', value })}
      />
      {draft.steps.map((step, i) => {
        const range = ranges[i];
        const rangeText = range
          ? `${formatDayMonth(fromDayKey(range.startDate))} – ${formatShortDate(fromDayKey(range.endDate))}`
          : 'Enter the number of days to see the dates.';
        return (
          <View key={step.key} style={styles.card}>
            <AppText variant="bodyStrong" accessibilityRole="header">
              Step {i + 1}
            </AppText>
            <TextField
              ref={fieldRef(`step.${i}.dosage`)}
              label="Amount"
              hint="For example, 20 mg."
              value={step.dosage}
              error={errors[`step.${i}.dosage`]}
              onChangeText={(value) =>
                dispatch({ type: 'setStepField', key: step.key, field: 'dosage', value })
              }
            />
            <TextField
              ref={fieldRef(`step.${i}.days`)}
              label="How many days"
              value={step.days}
              error={errors[`step.${i}.days`]}
              keyboardType="number-pad"
              onChangeText={(value) =>
                dispatch({ type: 'setStepField', key: step.key, field: 'days', value })
              }
            />
            <AppText tone="textMuted">{rangeText}</AppText>
            {isMany && (
              <View style={styles.remove}>
                <Button
                  variant="ghost"
                  label="Remove"
                  accessibilityLabel={`Remove step ${i + 1}`}
                  onPress={() => dispatch({ type: 'removeStep', key: step.key })}
                />
              </View>
            )}
          </View>
        );
      })}
      {errors.steps && (
        <AppText tone="alertStrong" variant="bodyStrong">
          {errors.steps}
        </AppText>
      )}
      {draft.steps.length < MAX_STEPS && (
        <View style={styles.add}>
          <Button
            variant="secondary"
            label="+ Add a step"
            accessibilityLabel="Add a step"
            onPress={() => dispatch({ type: 'addStep' })}
          />
        </View>
      )}
      <TimingEditor {...props} />
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  editor: { gap: spacing.lg },
  intro: { gap: spacing.xs },
  card: {
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
  },
  remove: { alignSelf: 'flex-end' },
  add: { alignSelf: 'flex-start' },
});

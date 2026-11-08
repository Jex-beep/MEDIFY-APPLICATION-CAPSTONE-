import { StyleSheet, View } from 'react-native';

import { CheckboxRow } from '@/components/ui/CheckboxRow';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';
import { TextField } from '@/components/ui/TextField';
import type { MealRelation } from '@/data/types';
import { findDuplicate, type ValidationContext } from '@/domain/medicine-validation';
import { spacing } from '@/theme';

import type { StepProps } from './step-props';

const MEAL_OPTIONS: readonly RadioOption<MealRelation>[] = [
  { value: 'beforeMeal', label: 'Before a meal' },
  { value: 'afterMeal', label: 'After a meal' },
  { value: 'none', label: 'No meal requirement' },
];

type StepDetailsProps = StepProps & { ctx: ValidationContext };

/** Step 1, "What you take" (152, 176). */
export function StepDetails({ draft, errors, dispatch, fieldRef, ctx }: StepDetailsProps) {
  const duplicate = ctx.mode === 'add' ? findDuplicate(draft.name, ctx.existing) : undefined;
  return (
    <View style={styles.step}>
      <TextField
        ref={fieldRef('name')}
        label="Medicine name"
        hint="Copy the name from the label or prescription."
        value={draft.name}
        error={errors.name}
        autoCapitalize="words"
        onChangeText={(value) => dispatch({ type: 'setField', field: 'name', value })}
      />
      {duplicate && (
        <View style={styles.duplicate}>
          <NoticeBox tone="late" title={`You already have ${duplicate.name} ${duplicate.dosage} in your list.`}>
            Two separate entries are not checked against each other, so you could be reminded twice
            and could take a double dose. To change times, edit the existing entry instead.
          </NoticeBox>
          <CheckboxRow
            ref={fieldRef('duplicate')}
            label="This is a separate prescription"
            isChecked={draft.isSeparatePrescription}
            error={errors.duplicate}
            onChange={(value) =>
              dispatch({ type: 'setField', field: 'isSeparatePrescription', value })
            }
          />
        </View>
      )}
      <TextField
        ref={fieldRef('dosage')}
        label="Amount for one dose"
        hint="For example, 500 mg or 1 tablet."
        value={draft.dosage}
        error={errors.dosage}
        onChangeText={(value) => dispatch({ type: 'setField', field: 'dosage', value })}
      />
      <TextField
        ref={fieldRef('form')}
        label="Form"
        hint="Optional. Tablet, capsule, syrup."
        value={draft.form}
        error={errors.form}
        onChangeText={(value) => dispatch({ type: 'setField', field: 'form', value })}
      />
      <RadioGroup
        ref={fieldRef('meal')}
        label="Meal instruction"
        hint="As written on your prescription. Medify shows this with the dose and changes no timing."
        options={MEAL_OPTIONS}
        value={draft.mealRelation}
        error={errors.meal}
        onChange={(value) => dispatch({ type: 'setField', field: 'mealRelation', value })}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: spacing.xl },
  duplicate: { gap: spacing.sm },
});

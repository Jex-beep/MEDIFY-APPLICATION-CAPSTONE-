import { StyleSheet, View } from 'react-native';

import { NoticeBox } from '@/components/ui/NoticeBox';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';
import type { Priority } from '@/data/types';
import { spacing } from '@/theme';

import type { StepProps } from './step-props';

const PRIORITY_OPTIONS: readonly RadioOption<Priority>[] = [
  {
    value: 'high',
    label: 'High — tell my companion quickly',
    description: 'Your companion is told 15 minutes after the scheduled time.',
  },
  {
    value: 'medium',
    label: 'Medium',
    description: 'Your companion is told 30 minutes after the scheduled time.',
  },
  {
    value: 'low',
    label: 'Low — allow more time',
    description: 'Your companion is told an hour after the scheduled time.',
  },
];

const COMPANION_SEES =
  'Its name, dose and schedule are visible to a companion you have accepted.';
const COMPANION_ALERT =
  "If a dose isn't confirmed in time, their alert names the medicine, the dose and the time.";

type StepPriorityProps = StepProps & {
  /** Edit mode: the new times would start tomorrow (D4). */
  changesStartTomorrow: boolean;
  medicineName: string;
};

/** Step 3, "If you miss it" (153, 176). */
export function StepPriority({
  draft,
  errors,
  dispatch,
  fieldRef,
  changesStartTomorrow,
  medicineName,
}: StepPriorityProps) {
  const isWindow =
    draft.timingKind === 'window' &&
    (draft.frequency === 'daily' ||
      draft.frequency === 'alternateDay' ||
      draft.frequency === 'tapering');
  return (
    <View style={styles.step}>
      {changesStartTomorrow && (
        <NoticeBox tone="info" title="Your new times start tomorrow.">
          {`Today's doses of ${medicineName} keep their current times, because today's doses have already begun.`}
        </NoticeBox>
      )}
      {draft.isAsNeeded ? (
        <NoticeBox tone="neutral">
          As-needed medicines have no missed doses, so your companion is never alerted about them.
        </NoticeBox>
      ) : (
        <>
          <NoticeBox tone="late">
            Priority decides only how soon your companion is told. It carries no medical meaning.
            Any decision about your dose rests with the person who prescribed it.
          </NoticeBox>
          <RadioGroup
            ref={fieldRef('priority')}
            label="Priority"
            hint={
              isWindow ? 'For a time window, this counts from the end of the window.' : undefined
            }
            options={PRIORITY_OPTIONS}
            value={draft.priority}
            error={errors.priority}
            onChange={(value) => dispatch({ type: 'setField', field: 'priority', value })}
          />
        </>
      )}
      <NoticeBox tone="late" title="Your companion can see this medicine.">
        {draft.isAsNeeded ? COMPANION_SEES : `${COMPANION_SEES} ${COMPANION_ALERT}`}
      </NoticeBox>
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: spacing.xl },
});

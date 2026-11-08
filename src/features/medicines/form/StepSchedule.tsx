import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { DateStepper } from '@/components/ui/DateStepper';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { RadioGroup, type RadioOption } from '@/components/ui/RadioGroup';
import { SwitchRow } from '@/components/ui/SwitchRow';
import { joinList, previewDays, type Frequency } from '@/domain/medicine-draft';
import { formatWeekdayDayMonth, isValidDayKey } from '@/lib/dates';
import { spacing } from '@/theme';

import { IntervalEditor } from './IntervalEditor';
import type { StepProps } from './step-props';
import { TaperStepsEditor } from './TaperStepsEditor';
import { TimingEditor } from './TimingEditor';

const FREQUENCY_OPTIONS: readonly RadioOption<Frequency>[] = [
  { value: 'daily', label: 'Every day', description: 'The same times every day.' },
  {
    value: 'alternateDay',
    label: 'Every other day',
    description: 'One day on, one day off, counted from the start date.',
  },
  {
    value: 'tapering',
    label: 'Reducing dose',
    description: 'The amount changes over a set of stages.',
  },
  {
    value: 'interval',
    label: 'Every few hours',
    description: 'A fixed gap between doses, such as every 8 hours.',
  },
];

function AlternateDayEditor(props: StepProps) {
  const { draft, errors, dispatch, today } = props;
  const days = isValidDayKey(draft.startDate) ? previewDays(draft.startDate, today) : [];
  return (
    <View style={styles.step}>
      <DateStepper
        label="First dose day"
        value={draft.startDate}
        today={today}
        error={errors.startDate}
        onChange={(value) => dispatch({ type: 'setField', field: 'startDate', value })}
      />
      {days.length > 0 && (
        <AppText tone="textMuted">
          Next dose days: {joinList(days.map(formatWeekdayDayMonth))}.
        </AppText>
      )}
      <TimingEditor {...props} />
    </View>
  );
}

function FrequencyEditor(props: StepProps) {
  switch (props.draft.frequency) {
    case 'daily':
      return <TimingEditor {...props} />;
    case 'alternateDay':
      return <AlternateDayEditor {...props} />;
    case 'tapering':
      return <TaperStepsEditor {...props} />;
    case 'interval':
      return <IntervalEditor {...props} />;
  }
}

/** Step 2, "When you take it" (153–155, 176–178). */
export function StepSchedule(props: StepProps) {
  const { draft, dispatch } = props;
  const asNeeded = (
    <SwitchRow
      label="I take this only when I need it"
      description="Medify will not schedule doses, and will not stop you recording a second dose."
      isOn={draft.isAsNeeded}
      onChange={(value) => dispatch({ type: 'setField', field: 'isAsNeeded', value })}
    />
  );
  if (draft.isAsNeeded) {
    return (
      <View style={styles.step}>
        {asNeeded}
        <NoticeBox tone="neutral" title="No times to set">
          You record each dose when you take it. The duplicate-entry guard does not apply, because
          there is no next scheduled dose to measure it against.
        </NoticeBox>
      </View>
    );
  }
  return (
    <View style={styles.step}>
      <RadioGroup
        label="How often"
        options={FREQUENCY_OPTIONS}
        value={draft.frequency}
        onChange={(value) => dispatch({ type: 'setField', field: 'frequency', value })}
      />
      <FrequencyEditor {...props} />
      {asNeeded}
    </View>
  );
}

const styles = StyleSheet.create({
  step: { gap: spacing.xl },
});

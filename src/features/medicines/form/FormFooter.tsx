import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { ProgressDots } from '@/components/ui/ProgressDots';
import { spacing } from '@/theme';

type FormFooterProps = {
  step: number;
  isEdit: boolean;
  isBusy: boolean;
  /** Visible "Please fix 2 things on this page." after a failed Next. */
  summary: string | null;
  submitError: string | null;
  onBack: () => void;
  onNext: () => void;
  onSave: () => void;
};

const TOTAL_STEPS = 3;

/** Back / Next / Save, the save error, and the step dots (152–154, 176). */
export function FormFooter({
  step,
  isEdit,
  isBusy,
  summary,
  submitError,
  onBack,
  onNext,
  onSave,
}: FormFooterProps) {
  const isLast = step === TOTAL_STEPS;
  return (
    <View style={styles.footer}>
      {summary && (
        <AppText tone="alertStrong" variant="bodyStrong">
          {summary}
        </AppText>
      )}
      {submitError && (
        <AppText tone="alertStrong" variant="bodyStrong" role="alert" accessibilityLiveRegion="assertive">
          {submitError}
        </AppText>
      )}
      <View style={styles.buttons}>
        {step > 1 && (
          <Button variant="secondary" label="Back" onPress={onBack} isDisabled={isBusy} />
        )}
        {isLast ? (
          <Button label={isEdit ? 'Save changes' : 'Save medicine'} onPress={onSave} isBusy={isBusy} />
        ) : (
          <Button label="Next" onPress={onNext} />
        )}
      </View>
      <ProgressDots step={step} total={TOTAL_STEPS} />
    </View>
  );
}

const styles = StyleSheet.create({
  footer: { gap: spacing.md, marginTop: spacing.xl },
  buttons: { flexDirection: 'row', justifyContent: 'flex-end', flexWrap: 'wrap', gap: spacing.md },
});

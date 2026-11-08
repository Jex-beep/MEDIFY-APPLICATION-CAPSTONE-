import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { DoseView } from '@/data/types';
import { formatTime } from '@/lib/format';

type SkipDoseDialogProps = {
  dose: DoseView;
  isBusy: boolean;
  errorMessage: string | null;
  onSkip: () => void;
  onClose: () => void;
};

/** A skip silences the companion alert (FR-18), so it gets its own prompt (D5.2). */
export function SkipDoseDialog({ dose, isBusy, errorMessage, onSkip, onClose }: SkipDoseDialogProps) {
  return (
    <Dialog
      isVisible
      onClose={isBusy ? () => undefined : onClose}
      title={`Skip ${dose.medication.name} — ${formatTime(dose.scheduledAt)}?`}
      actions={
        <>
          <Button
            variant="secondary"
            label="Keep it"
            onPress={onClose}
            isDisabled={isBusy}
            style={styles.action}
          />
          <Button
            variant="danger-outline"
            label="Skip dose"
            accessibilityLabel={`Skip ${dose.medication.name} dose`}
            onPress={onSkip}
            style={styles.action}
            isBusy={isBusy}
          />
        </>
      }>
      <AppText tone="textMuted" style={styles.center}>
        This dose will be recorded as skipped on purpose and your companion will not be alerted.
      </AppText>
      {errorMessage && (
        <AppText
          tone="alertStrong"
          variant="bodyStrong"
          style={styles.center}
          accessibilityLiveRegion="assertive"
          role="alert">
          {errorMessage}
        </AppText>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  action: { flex: 1 },
});

import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

type StopMedicineDialogProps = {
  name: string;
  isBusy: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

/** Confirms a stop (FR-08). Stopping never deletes anything (D5). */
export function StopMedicineDialog({
  name,
  isBusy,
  errorMessage,
  onConfirm,
  onClose,
}: StopMedicineDialogProps) {
  return (
    <Dialog
      isVisible
      onClose={isBusy ? () => undefined : onClose}
      title={`Stop taking ${name}?`}
      actions={
        <>
          <Button
            variant="secondary"
            label="Keep taking it"
            onPress={onClose}
            isDisabled={isBusy}
            style={styles.action}
          />
          <Button
            variant="danger-outline"
            label="Stop taking this"
            accessibilityLabel={`Stop taking ${name}`}
            onPress={onConfirm}
            isBusy={isBusy}
            style={styles.action}
          />
        </>
      }>
      <AppText tone="textMuted" style={styles.center}>
        {name} will no longer appear on your Today list from now on, and your companion will not be
        alerted about it. Doses you already recorded stay in your record. You can start it again
        at any time.
      </AppText>
      <AppText variant="bodyStrong" style={styles.center}>
        Only stop a medicine if the person who prescribed it told you to.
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
  action: { flexGrow: 1 },
});

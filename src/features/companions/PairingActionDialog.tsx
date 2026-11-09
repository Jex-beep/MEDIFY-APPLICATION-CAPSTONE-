import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { DialogCopy } from '@/domain/companion-copy';

type PairingActionDialogProps = {
  copy: DialogCopy;
  isBusy: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

/** Pause / End / Cancel request / Decline / Stop looking out (D14). Escape closes on web. */
export function PairingActionDialog({ copy, isBusy, errorMessage, onConfirm, onClose }: PairingActionDialogProps) {
  return (
    <Dialog
      isVisible
      onClose={isBusy ? () => undefined : onClose}
      title={copy.title}
      actions={
        <>
          <Button variant="secondary" label={copy.keepLabel} onPress={onClose} isDisabled={isBusy} style={styles.action} />
          <Button
            variant={copy.isDestructive ? 'danger-outline' : 'primary'}
            label={copy.confirmLabel}
            onPress={onConfirm}
            isBusy={isBusy}
            style={styles.action}
          />
        </>
      }>
      <AppText tone="textMuted" style={styles.center}>
        {copy.body}
      </AppText>
      {errorMessage && <DialogError message={errorMessage} />}
    </Dialog>
  );
}

export function DialogError({ message }: { message: string }) {
  return (
    <AppText tone="alertStrong" variant="bodyStrong" style={styles.center} accessibilityLiveRegion="assertive" role="alert">
      {message}
    </AppText>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  action: { flexGrow: 1 },
});

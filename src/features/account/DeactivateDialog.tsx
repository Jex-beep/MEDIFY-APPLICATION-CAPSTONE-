import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { ACCOUNT_COPY } from '@/domain/account-copy';

type DeactivateDialogProps = {
  isBusy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
};

/** "Deactivate your account?" (165 / 183). [SIGN-OFF] C44: no "one year" sentence. */
export function DeactivateDialog({ isBusy, error, onCancel, onConfirm }: DeactivateDialogProps) {
  const cancel = () => {
    if (!isBusy) onCancel();
  };
  return (
    <Dialog
      isVisible
      onClose={cancel}
      title={ACCOUNT_COPY.deactivateDialogTitle}
      actions={
        <>
          <Button variant="secondary" label="Cancel" onPress={cancel} />
          <Button label="Deactivate" onPress={onConfirm} isBusy={isBusy} />
        </>
      }>
      <AppText style={styles.centre}>{ACCOUNT_COPY.deactivateDialogBody}</AppText>
      {error && (
        <AppText tone="alertStrong" role="alert" style={styles.centre}>
          {error}
        </AppText>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  centre: { textAlign: 'center' },
});

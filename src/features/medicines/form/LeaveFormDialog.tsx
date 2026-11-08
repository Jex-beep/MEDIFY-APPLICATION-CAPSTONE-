import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';

type LeaveFormDialogProps = {
  onStay: () => void;
  onLeave: () => void;
};

/** Asked before leaving a form with unsaved changes (D8). */
export function LeaveFormDialog({ onStay, onLeave }: LeaveFormDialogProps) {
  return (
    <Dialog
      isVisible
      onClose={onStay}
      title="Leave without saving?"
      actions={
        <>
          <Button variant="secondary" label="Keep editing" onPress={onStay} style={styles.action} />
          <Button variant="danger-outline" label="Leave" onPress={onLeave} style={styles.action} />
        </>
      }>
      <AppText tone="textMuted" style={styles.center}>
        The details you entered will not be saved.
      </AppText>
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  action: { flexGrow: 1 },
});

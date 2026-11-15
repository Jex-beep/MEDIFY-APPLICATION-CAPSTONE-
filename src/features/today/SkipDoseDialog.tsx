import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { DoseView } from '@/data/types';
import { OFFLINE_COPY } from '@/domain/offline-copy';
import { useOfflineStatus } from '@/features/offline/use-offline-status';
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
  // Offline on the phone: the skip waits on this phone (it-11 Step 12).
  const isOffline = useOfflineStatus().isOffline;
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
        This dose will be recorded as skipped on purpose, so no companion is alerted about it.
      </AppText>
      {isOffline && (
        <AppText tone="lateStrong" style={styles.center}>
          {OFFLINE_COPY.dialogOfflineNote}
        </AppText>
      )}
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

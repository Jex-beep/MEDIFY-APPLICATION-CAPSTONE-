import { StyleSheet } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import type { DoseView } from '@/data/types';
import { OFFLINE_COPY } from '@/domain/offline-copy';
import { useOfflineStatus } from '@/features/offline/use-offline-status';
import { formatTime } from '@/lib/format';

import { doseSummary } from './dose-copy';

type ConfirmDoseDialogProps = {
  dose: DoseView;
  /** Late variant for doses that were not confirmed in time (FR-30b). */
  isLate: boolean;
  now: Date;
  /** When Undo would expire if shorter than two hours; null means two hours. */
  undoUntil: Date | null;
  isBusy: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onClose: () => void;
};

/**
 * Second tap of the confirm flow (NFR-02). "Not now" closes and records nothing (D5.1).
 */
export function ConfirmDoseDialog({
  dose,
  isLate,
  now,
  undoUntil,
  isBusy,
  errorMessage,
  onConfirm,
  onClose,
}: ConfirmDoseDialogProps) {
  // Offline on the phone: the confirmation waits on this phone (it-11 Step 12).
  const isOffline = useOfflineStatus().isOffline;
  const title = `${dose.medication.name} — ${formatTime(dose.scheduledAt)}`;
  const undoText = undoUntil
    ? `Undo stays on the card until ${formatTime(undoUntil)}.`
    : 'Undo stays on the card for two hours.';
  const body = isLate
    ? `${doseSummary(dose)}. This records the dose as taken late, at ${formatTime(now)}.${
        // Only when the server says a companion will actually hear it (it-4 D12, C22).
        dose.companionWillHearLate ? ' Your companion will be told it has now been taken.' : ''
      }`
    : `${doseSummary(dose)}. Confirming records this dose as taken. If you tap it by mistake, ${undoText}`;

  return (
    <Dialog
      isVisible
      onClose={isBusy ? () => undefined : onClose}
      title={title}
      actions={
        <>
          <Button
            variant="secondary"
            label="Not now"
            onPress={onClose}
            isDisabled={isBusy}
            style={styles.action}
          />
          <Button
            label="Confirm"
            accessibilityLabel={`Confirm ${dose.medication.name} ${isLate ? 'taken late' : 'taken'}`}
            onPress={onConfirm}
            style={styles.action}
            isBusy={isBusy}
          />
        </>
      }>
      <AppText tone="textMuted" style={styles.center}>
        {body}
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

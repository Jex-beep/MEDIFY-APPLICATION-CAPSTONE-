import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { NoticeBox } from '@/components/ui/NoticeBox';
import type { AsNeededErrorCode, AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';
import type { Result } from '@/data/types';
import { isRecent } from '@/domain/as-needed';
import {
  AS_NEEDED_COPY,
  dialogBody,
  dialogTitle,
  lastRecordedLine,
  recentNotice,
} from '@/domain/as-needed-copy';
import { newRequestId } from '@/lib/request-id';

type RecordDoseDialogProps = {
  medicine: AsNeededMedicine;
  now: Date;
  recentMinutes: number;
  isBusy: boolean;
  onRecord: (
    requestId: string,
    acknowledgeRecent: boolean,
  ) => Promise<Result<AsNeededIntake, AsNeededErrorCode>>;
  /** Recorded: the dialog is done. `notice` is set when Today could not be refreshed yet. */
  onRecorded: (notice: string | null) => void;
  onClose: () => void;
};

/**
 * "Record a dose of Paracetamol?" (it-9 D7). One request id per opened dialog, reused for
 * every submit, so a retry after a lost answer can never record twice. States facts and asks;
 * never gives dosing advice.
 */
export function RecordDoseDialog({
  medicine,
  now,
  recentMinutes,
  isBusy,
  onRecord,
  onRecorded,
  onClose,
}: RecordDoseDialogProps) {
  const [requestId] = useState(() => newRequestId());
  const [serverRecent, setServerRecent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Blocks a second submit before the busy state has re-rendered (double tap).
  const isSubmitting = useRef(false);

  const isRecentVariant =
    serverRecent !== null || isRecent(medicine.lastTakenAt, now, recentMinutes);
  const notice = serverRecent ?? recentNotice(medicine.name, medicine.lastTakenAt, now);

  const submit = async () => {
    if (isSubmitting.current) return;
    isSubmitting.current = true;
    setError(null);
    try {
      const result = await onRecord(requestId, isRecentVariant);
      if (result.ok) onRecorded(null);
      else if (result.error.code === 'RECORDED_NOT_REFRESHED') onRecorded(result.error.message);
      else if (result.error.code === 'RECENT_INTAKE') setServerRecent(result.error.message);
      else setError(result.error.message);
    } catch {
      // The outcome is unknown; retrying with the same id is safe.
      setError(AS_NEEDED_COPY.networkRecord);
    } finally {
      isSubmitting.current = false;
    }
  };

  const confirmLabel = isRecentVariant ? AS_NEEDED_COPY.confirmAnother : AS_NEEDED_COPY.confirm;

  return (
    <Dialog
      isVisible
      onClose={isBusy ? () => undefined : onClose}
      title={dialogTitle(medicine.name)}
      actions={
        <>
          <Button
            variant="secondary"
            label={AS_NEEDED_COPY.cancel}
            onPress={onClose}
            isDisabled={isBusy}
            style={styles.action}
          />
          <Button
            label={confirmLabel}
            accessibilityLabel={`${confirmLabel} of ${medicine.name}`}
            onPress={() => void submit()}
            isBusy={isBusy}
            style={styles.action}
          />
        </>
      }>
      <AppText tone="textMuted" style={styles.center}>
        {dialogBody(medicine.name, medicine.dosage)}
      </AppText>
      {medicine.lastTakenAt && (
        <AppText style={styles.center}>{lastRecordedLine(medicine.lastTakenAt, now)}</AppText>
      )}
      {isRecentVariant && (
        <View style={styles.notice} accessibilityLiveRegion="polite" aria-live="polite">
          <NoticeBox tone="late">{notice}</NoticeBox>
        </View>
      )}
      {error && (
        <AppText
          tone="alertStrong"
          variant="bodyStrong"
          style={styles.center}
          accessibilityLiveRegion="assertive"
          role="alert">
          {error}
        </AppText>
      )}
    </Dialog>
  );
}

const styles = StyleSheet.create({
  center: { textAlign: 'center' },
  notice: { alignSelf: 'stretch' },
  action: { flex: 1 },
});

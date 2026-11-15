import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { AppText } from '@/components/ui/AppText';
import { Banner } from '@/components/ui/Banner';
import { headingProps } from '@/components/ui/heading';
import { NoticeBox } from '@/components/ui/NoticeBox';
import type { AsNeededIntake, AsNeededMedicine } from '@/data/as-needed-types';
import { AS_NEEDED_COPY } from '@/domain/as-needed-copy';
import { OFFLINE_COPY } from '@/domain/offline-copy';
import type { TodayFilter } from '@/domain/today';
import { useOfflineStatus } from '@/features/offline/use-offline-status';
import { spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { ActionError, TodayError } from '../TodayStatus';
import { AsNeededCard } from './AsNeededCard';
import { RecordDoseDialog } from './RecordDoseDialog';
import type { UseAsNeededResult } from './use-as-needed';

type AsNeededSectionProps = {
  asNeeded: UseAsNeededResult;
  filter: TodayFilter;
  isWide: boolean;
  /** Called when the record dialog opens (Today stops listening for a spoken name, it-12). */
  onOpenDialog?: () => void;
};

const CARD_MIN_WIDTH = 280;
const CARD_MAX_WIDTH = 480;

/** The section shows for "To take" and "Taken"; "Not confirmed" is about scheduled doses only. */
export function showsAsNeeded(filter: TodayFilter): boolean {
  return filter === 'toTake' || filter === 'taken';
}

/**
 * "As needed" on Today (mockup 175, it-9 D7): one card per as-needed medicine, the record
 * dialog and Undo. Counters and filters are not changed by it.
 */
export function AsNeededSection({ asNeeded, filter, isWide, onOpenDialog }: AsNeededSectionProps) {
  const motion = useMotion();
  const [dialogMedicine, setDialogMedicine] = useState<AsNeededMedicine | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const isUndoing = useRef(false);
  const { isOffline } = useOfflineStatus();

  const { day, now, status, errorMessage, pendingId } = asNeeded;
  // Offline on the phone: as-needed records need a connection (it-11 D11), so say that instead.
  const isOfflineFailure = status === 'error' && asNeeded.isNetworkError && isOffline;
  const offlineNote = <NoticeBox tone="late">{OFFLINE_COPY.asNeededOffline}</NoticeBox>;
  if (!showsAsNeeded(filter)) return null;
  // A first load that failed: say so rather than hiding the section silently.
  if (!day) {
    if (status !== 'error') return null;
    return isOfflineFailure ? (
      offlineNote
    ) : (
      <TodayError message={errorMessage ?? AS_NEEDED_COPY.loadFailed} onRetry={asNeeded.retry} />
    );
  }
  if (day.medicines.length === 0) return null;

  const openDialog = (medicine: AsNeededMedicine) => {
    onOpenDialog?.();
    setActionError(null);
    setDialogMedicine(medicine);
  };
  const closeDialog = () => {
    if (pendingId === null) setDialogMedicine(null);
  };
  const onRecorded = (message: string | null) => {
    setDialogMedicine(null);
    if (message) setNotice(message);
  };

  const undo = async (intake: AsNeededIntake) => {
    // A second tap while the first Undo is in flight is ignored silently.
    if (isUndoing.current) return;
    isUndoing.current = true;
    setActionError(null);
    try {
      const result = await asNeeded.withdraw(intake.id);
      if (!result.ok) setActionError(result.error.message);
    } catch {
      setActionError(AS_NEEDED_COPY.networkUndo);
    } finally {
      isUndoing.current = false;
    }
  };

  return (
    <Animated.View entering={motion.fadeIn} style={styles.section}>
      <View style={styles.intro}>
        <AppText variant="heading" {...headingProps(2)}>
          {AS_NEEDED_COPY.heading}
        </AppText>
        <AppText tone="textMuted">{AS_NEEDED_COPY.intro}</AppText>
      </View>
      {isOfflineFailure && offlineNote}
      {status === 'error' && errorMessage && !isOfflineFailure && (
        <TodayError message={errorMessage} onRetry={asNeeded.retry} />
      )}
      {notice && <Banner key={notice} message={notice} onDismiss={() => setNotice(null)} />}
      {actionError && <ActionError message={actionError} />}
      <View style={isWide ? styles.grid : styles.column}>
        {day.medicines.map((medicine) => (
          <View key={medicine.medicationId} style={isWide ? styles.cellWide : undefined}>
            <AsNeededCard
              medicine={medicine}
              now={now}
              pendingId={pendingId}
              onRecord={openDialog}
              onUndo={(intake) => void undo(intake)}
            />
          </View>
        ))}
      </View>
      {dialogMedicine && (
        <RecordDoseDialog
          key={dialogMedicine.medicationId}
          medicine={day.medicines.find((m) => m.medicationId === dialogMedicine.medicationId) ?? dialogMedicine}
          now={now}
          recentMinutes={day.recentMinutes}
          isBusy={pendingId === dialogMedicine.medicationId}
          onRecord={(requestId, acknowledgeRecent) =>
            asNeeded.record(dialogMedicine.medicationId, requestId, acknowledgeRecent)
          }
          onRecorded={onRecorded}
          onClose={closeDialog}
        />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  section: { gap: spacing.lg },
  intro: { gap: spacing.xs },
  column: { gap: spacing.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  cellWide: { flexGrow: 1, flexBasis: CARD_MIN_WIDTH, minWidth: CARD_MIN_WIDTH, maxWidth: CARD_MAX_WIDTH },
});

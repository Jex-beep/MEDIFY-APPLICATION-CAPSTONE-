import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Banner } from '@/components/ui/Banner';
import { Screen } from '@/components/ui/Screen';
import { AccountStatusBanner } from '@/features/auth/AccountStatusBanner';
import { CompanionAlertBanner } from '@/features/companions/CompanionAlertBanner';
import { useCompanions } from '@/features/companions/use-companions';
import { repositories } from '@/data';
import type { Medicine } from '@/data/types';
import { nextDoseAt } from '@/domain/regimen';
import { TodayError } from '@/features/today/TodayStatus';
import { useLayout } from '@/hooks/use-layout';
import { layout, spacing } from '@/theme';

import { useMedicinesCalendar } from './calendar/MedicinesCalendar';
import { MedicineAddedDialog } from './MedicineAddedDialog';
import { MedicineList, MedicinesEmpty, MedicinesSkeleton } from './MedicineList';
import {
  addedMessage,
  isFormNotice,
  isMedicineId,
  isSavedNotRefreshedNotice,
  SAVED_NOT_REFRESHED_MESSAGE,
  startedMessage,
  stoppedMessage,
  updatedMessage,
} from './medicine-copy';
import { MedicinesHeader } from './MedicinesHeader';
import { StopMedicineDialog } from './StopMedicineDialog';
import { useMedicines } from './use-medicines';

type MedicinesScreenProps = {
  /** Drawn behind the wide form: no dialogs, no notices, nothing interactive (D12). */
  isBackdrop?: boolean;
};

const UNEXPECTED_ERROR = 'Something went wrong and nothing was changed. Please try again.';

const goToAdd = () => router.push('/medicines/new');
const goToEdit = (medicine: Medicine) =>
  router.push({ pathname: '/medicines/[id]', params: { id: medicine.id } });

/** The Medicines tab (151, 176): list with Edit / Stop / Start again, and change notices. */
export function MedicinesScreen({ isBackdrop = false }: MedicinesScreenProps) {
  const list = useMedicines();
  const { isWide } = useLayout();
  const params = useLocalSearchParams<{ notice?: string; id?: string }>();
  const [addedText, setAddedText] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const [stopTarget, setStopTarget] = useState<Medicine | null>(null);
  const [stopError, setStopError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const { status, medicines, now } = list;
  // "Visible to your companion" only while one is active and can actually see (it-4 D12).
  const { myCompanion } = useCompanions().overview;
  const isVisibleToCompanion = myCompanion?.status === 'active' && myCompanion.isCounterpartActive;
  const calendar = useMedicinesCalendar({ medicines, now, isWide, isBackdrop });
  const hasList = status !== 'error' && medicines.length > 0;

  // The form returns here with ?notice=…&id=… (D8). Show it once (adjusting state during
  // render, as React recommends for derived updates), then clear the URL in an effect.
  const { notice, id } = params;
  const hasParams = notice !== undefined || id !== undefined;
  const noticeMedicine =
    isFormNotice(notice) && isMedicineId(id) ? medicines.find((m) => m.id === id) : undefined;
  const isSavedNotRefreshed = isSavedNotRefreshedNotice(notice);
  const noticeKey = noticeMedicine ? `${notice}:${id}` : isSavedNotRefreshed ? 'savedNotRefreshed' : null;
  const [shownNotice, setShownNotice] = useState<string | null>(null);
  if (!isBackdrop && status === 'ready' && noticeKey !== shownNotice) {
    setShownNotice(noticeKey);
    if (isSavedNotRefreshed) {
      setBanner(SAVED_NOT_REFRESHED_MESSAGE);
    } else if (noticeMedicine && notice === 'added') {
      const at = repositories.clock.now();
      setAddedText(addedMessage(noticeMedicine, nextDoseAt(noticeMedicine, at), at));
    } else if (noticeMedicine) {
      setBanner(updatedMessage(noticeMedicine.name, notice === 'updatedTomorrow'));
    }
  }
  // Clear only once shown (the list may still be catching up with a save) or when invalid.
  const isInvalid =
    hasParams && !(isFormNotice(notice) && isMedicineId(id)) && !isSavedNotRefreshed;
  const isShown = noticeKey !== null && shownNotice === noticeKey;
  useEffect(() => {
    if (isBackdrop || status !== 'ready' || !(isInvalid || isShown)) return;
    router.setParams({ notice: undefined, id: undefined });
  }, [isBackdrop, status, isInvalid, isShown]);

  const confirmStop = async () => {
    if (!stopTarget || list.pendingId) return;
    setStopError(null);
    try {
      const result = await list.stop(stopTarget.id);
      if (!result.ok && result.error.code === 'SAVED_NOT_REFRESHED') {
        // Stopped on the server; only the read-back failed. Close the dialog (review round 2).
        setStopTarget(null);
        return setBanner(result.error.message);
      }
      if (!result.ok) return setStopError(result.error.message);
      setStopTarget(null);
      setBanner(stoppedMessage(result.data.name));
    } catch {
      setStopError(UNEXPECTED_ERROR);
    }
  };

  const startAgain = async (medicine: Medicine) => {
    if (list.pendingId) return;
    setActionError(null);
    try {
      const result = await list.start(medicine.id);
      if (!result.ok && result.error.code === 'SAVED_NOT_REFRESHED') {
        return setBanner(result.error.message);
      }
      if (!result.ok) return setActionError(result.error.message);
      const at = repositories.clock.now();
      setBanner(startedMessage(result.data.name, nextDoseAt(result.data, at), at));
    } catch {
      setActionError(UNEXPECTED_ERROR);
    }
  };

  const body = () => {
    if (status === 'loading' && medicines.length === 0) return <MedicinesSkeleton />;
    if (status === 'error') {
      return <TodayError message={list.errorMessage ?? UNEXPECTED_ERROR} onRetry={list.retry} />;
    }
    if (medicines.length === 0) return <MedicinesEmpty onAdd={goToAdd} />;
    return (
      <MedicineList
        medicines={medicines}
        now={now}
        isWide={isWide}
        isVisibleToCompanion={isVisibleToCompanion}
        pendingId={list.pendingId}
        onEdit={goToEdit}
        onStop={(medicine) => {
          setStopError(null);
          setStopTarget(medicine);
        }}
        onStart={startAgain}
      />
    );
  };

  return (
    <Screen>
      <View style={styles.column}>
        <MedicinesHeader
          now={now}
          isWide={isWide}
          onAdd={goToAdd}
          hasAddButton={medicines.length > 0}
        />
        {!isBackdrop && <AccountStatusBanner />}
        {!isBackdrop && <CompanionAlertBanner />}
        {banner && !isBackdrop && (
          <Banner key={banner} message={banner} onDismiss={() => setBanner(null)} />
        )}
        {actionError && !isBackdrop && (
          <AppText tone="alertStrong" variant="bodyStrong" role="alert">
            {actionError}
          </AppText>
        )}
        {hasList && isWide && calendar.card}
        {hasList && calendar.notice}
        {body()}
        {hasList && !isWide && calendar.card}
      </View>
      {stopTarget && !isBackdrop && (
        <StopMedicineDialog
          name={stopTarget.name}
          isBusy={list.pendingId === stopTarget.id}
          errorMessage={stopError}
          onConfirm={confirmStop}
          onClose={() => setStopTarget(null)}
        />
      )}
      {addedText && !isBackdrop && (
        <MedicineAddedDialog message={addedText} onClose={() => setAddedText(null)} />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: {
    width: '100%',
    maxWidth: layout.singleColumn,
    alignSelf: 'center',
    gap: spacing.xl,
  },
});

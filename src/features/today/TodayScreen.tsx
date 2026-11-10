import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Banner } from '@/components/ui/Banner';
import { Screen } from '@/components/ui/Screen';
import { AccountStatusBanner } from '@/features/auth/AccountStatusBanner';
import { CompanionAlertBanner } from '@/features/companions/CompanionAlertBanner';
import { SupplyLowBanner } from '@/features/supply/SupplyLowBanner';
import type { DoseView } from '@/data/types';
import {
  buildTodayView,
  countByBucket,
  predictedUndoUntil,
  type TodayFilter,
} from '@/domain/today';
import { useLayout } from '@/hooks/use-layout';
import { layout, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { ConfirmDoseDialog } from './ConfirmDoseDialog';
import type { DoseActions } from './dose-actions';
import { DoseList } from './DoseList';
import { DoseOverview } from './DoseOverview';
import { EmptyToday } from './EmptyToday';
import { FilterEmpty } from './FilterEmpty';
import { SkipDoseDialog } from './SkipDoseDialog';
import { StatusCounters } from './StatusCounters';
import { TodayHeader } from './TodayHeader';
import { ActionError, TodaySkeleton, TodayError } from './TodayStatus';
import { useToday } from './use-today';

type DialogState = { kind: 'confirm' | 'confirmLate' | 'skip'; dose: DoseView } | null;

const UNEXPECTED_ERROR = 'Something went wrong and nothing was recorded. Please try again.';

export function TodayScreen() {
  const today = useToday();
  const { isWide } = useLayout();
  const motion = useMotion();
  const [filter, setFilter] = useState<TodayFilter>('toTake');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** A write that succeeded but could not be read back (review round 2). */
  const [notice, setNotice] = useState<string | null>(null);
  // Blocks a second submit before the busy state has re-rendered (double tap, D6).
  const isSubmitting = useRef(false);
  const isUndoing = useRef(false);

  const openDialog = (next: DialogState) => {
    setDialogError(null);
    setActionError(null);
    setDialog(next);
  };
  const closeDialog = () => {
    if (!isSubmitting.current) setDialog(null);
  };

  const submit = async () => {
    if (!dialog || isSubmitting.current) return;
    isSubmitting.current = true;
    try {
      const { kind, dose } = dialog;
      const result =
        kind === 'skip' ? await today.skip(dose.id) : await today.confirm(dose.id, kind === 'confirmLate');
      if (result.ok) setDialog(null);
      else if (result.error.code === 'RECORDED_NOT_REFRESHED') {
        setDialog(null);
        setNotice(result.error.message);
      } else setDialogError(result.error.message);
    } catch {
      setDialogError(UNEXPECTED_ERROR);
    } finally {
      isSubmitting.current = false;
    }
  };

  const undo = async (dose: DoseView) => {
    // A second tap while the first Undo is in flight is ignored silently.
    if (isUndoing.current) return;
    isUndoing.current = true;
    setActionError(null);
    try {
      const result = await today.withdraw(dose.id);
      if (!result.ok && result.error.code === 'RECORDED_NOT_REFRESHED') setNotice(result.error.message);
      else if (!result.ok) setActionError(result.error.message);
    } catch {
      setActionError(UNEXPECTED_ERROR);
    } finally {
      isUndoing.current = false;
    }
  };

  if (today.status === 'loading' && !today.day) {
    return (
      <Screen>
        <View style={styles.single}>
          <TodaySkeleton />
        </View>
      </Screen>
    );
  }

  if (today.status === 'error' || !today.day) {
    return (
      <Screen>
        <View style={styles.single}>
          <TodayError message={today.errorMessage ?? UNEXPECTED_ERROR} onRetry={today.retry} />
        </View>
      </Screen>
    );
  }

  const { day, now } = today;
  const actions: DoseActions = {
    now,
    isWide,
    pendingId: today.pendingId,
    onTake: (dose) =>
      openDialog({ kind: dose.state === 'notConfirmed' ? 'confirmLate' : 'confirm', dose }),
    onSkip: (dose) => openDialog({ kind: 'skip', dose }),
    onUndo: undo,
  };
  const view = buildTodayView(day.doses, filter);
  const isOverview = view.density === 'compact';
  const isBusy = dialog !== null && today.pendingId === dialog.dose.id;

  return (
    <Screen>
      <View style={[styles.content, isOverview && isWide && styles.contentWide]}>
        <View style={styles.top}>
          <TodayHeader displayName={day.profile.displayName} date={now} />
          <AccountStatusBanner />
          <CompanionAlertBanner />
          <SupplyLowBanner />
          {day.doses.length > 0 && (
            <StatusCounters
              counts={countByBucket(day.doses)}
              filter={filter}
              isWide={isWide}
              onChange={setFilter}
            />
          )}
        </View>
        {notice && <Banner key={notice} message={notice} onDismiss={() => setNotice(null)} />}
        {actionError && <ActionError message={actionError} />}
        {day.doses.length === 0 ? (
          <EmptyToday />
        ) : (
          <Animated.View key={filter} entering={motion.fadeIn}>
            {view.periods.length === 0 && <FilterEmpty filter={filter} />}
            {view.periods.length > 0 && isOverview && (
              <DoseOverview periods={view.periods} actions={actions} />
            )}
            {view.periods.length > 0 && !isOverview && (
              <DoseList periods={view.periods} filter={filter} actions={actions} />
            )}
          </Animated.View>
        )}
      </View>

      {dialog && dialog.kind !== 'skip' && (
        <ConfirmDoseDialog
          dose={dialog.dose}
          isLate={dialog.kind === 'confirmLate'}
          now={now}
          undoUntil={predictedUndoUntil(day.doses, dialog.dose, now)}
          isBusy={isBusy}
          errorMessage={dialogError}
          onConfirm={submit}
          onClose={closeDialog}
        />
      )}
      {dialog && dialog.kind === 'skip' && (
        <SkipDoseDialog
          dose={dialog.dose}
          isBusy={isBusy}
          errorMessage={dialogError}
          onSkip={submit}
          onClose={closeDialog}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  single: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center' },
  content: {
    width: '100%',
    maxWidth: layout.singleColumn,
    alignSelf: 'center',
    gap: spacing.xl,
  },
  contentWide: { maxWidth: layout.maxContent },
  top: { gap: spacing.lg },
});

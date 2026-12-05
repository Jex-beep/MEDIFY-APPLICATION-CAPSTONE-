import { useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { Banner, type BannerTone } from '@/components/ui/Banner';
import { Screen } from '@/components/ui/Screen';
import { AccountStatusBanner } from '@/features/auth/AccountStatusBanner';
import { useAuth } from '@/features/auth/use-auth';
import { CompanionAlertBanner } from '@/features/companions/CompanionAlertBanner';
import { OfflineBanner } from '@/features/offline/OfflineBanner';
import { SyncAttentionList } from '@/features/offline/SyncAttentionList';
import { ReminderPromptCard } from '@/features/reminders/ReminderPromptCard';
import { SupplyLowBanner } from '@/features/supply/SupplyLowBanner';
import { useVoiceDialog } from '@/features/voice/use-voice-dialog';
import { VoiceBar } from '@/features/voice/VoiceBar';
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

import { AsNeededSection } from './as-needed/AsNeededSection';
import { useAsNeeded } from './as-needed/use-as-needed';
import { ConfirmDoseDialog } from './ConfirmDoseDialog';
import type { DoseActions } from './dose-actions';
import { DoseList } from './DoseList';
import { DoseOverview } from './DoseOverview';
import { NoDosesToday } from './EmptyToday';
import { FilterEmpty } from './FilterEmpty';
import { SkipDoseDialog } from './SkipDoseDialog';
import { StatusCounters } from './StatusCounters';
import { TodayHeader } from './TodayHeader';
import { ActionError, TodaySkeleton, TodayError } from './TodayStatus';
import { useDoseIntentDialog } from './use-dose-intent-dialog';
import { useToday } from './use-today';

/** openedBy 'voice': opened by a spoken name (it-12, 184); the card is outlined meanwhile. */
type DialogState = { kind: 'confirm' | 'confirmLate' | 'skip'; dose: DoseView; openedBy?: 'voice' } | null;

const UNEXPECTED_ERROR = 'Something went wrong and nothing was recorded. Please try again.';

/** Kept (on Medify, or on this phone): close the dialog and say so, never offer a retry. */
const isKeptCode = (code: string) => code === 'RECORDED_NOT_REFRESHED' || code === 'SAVED_ON_PHONE';

export function TodayScreen() {
  const today = useToday();
  const accountId = useAuth().profile?.id ?? null;
  const asNeeded = useAsNeeded();
  const { isWide } = useLayout();
  const motion = useMotion();
  const [filter, setFilter] = useState<TodayFilter>('toTake');
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  /** A write that succeeded but could not be read back (review round 2). */
  const [notice, setNoticeState] = useState<{ message: string; tone: BannerTone } | null>(null);
  // Only on this phone is never shown as saved: SAVED_ON_PHONE gets the late tone (it-11).
  const setNotice = (message: string | null, tone: BannerTone = 'taken') =>
    setNoticeState(message === null ? null : { message, tone });
  // Blocks a second submit before the busy state has re-rendered (double tap, D6).
  const isSubmitting = useRef(false);
  const isUndoing = useRef(false);

  const openDialog = (next: DialogState) => {
    // A dialog opened by a tap ends listening, so a late spoken name cannot follow it (it-12).
    if (next?.openedBy !== 'voice') voice.stop();
    setDialogError(null);
    setActionError(null);
    setDialog(next);
  };
  const closeDialog = () => {
    if (!isSubmitting.current) setDialog(null);
  };

  // A tapped reminder or a spoken name opens that dose's ordinary dialog; neither records
  // (it-10 D9, it-12 D11). A confirm or skip in flight keeps its dialog and its answer, and a
  // spoken name never replaces an open dialog or changes the filter under it: it is dropped.
  const openFor = (openedBy?: 'voice') => (kind: 'confirm' | 'confirmLate', dose: DoseView) => {
    if (isSubmitting.current || (openedBy === 'voice' && dialog !== null)) return;
    setFilter(kind === 'confirm' ? 'toTake' : 'notConfirmed');
    openDialog({ kind, dose, openedBy });
  };
  useDoseIntentDialog(today.day, today.now, { onOpen: openFor(), onNotice: setNotice, onReload: today.retry });
  const voice = useVoiceDialog(today.day, today.now, { onOpen: openFor('voice'), onNotice: setNotice });

  const submit = async () => {
    if (!dialog || isSubmitting.current) return;
    isSubmitting.current = true;
    try {
      const { kind, dose } = dialog;
      const result =
        kind === 'skip' ? await today.skip(dose.id) : await today.confirm(dose.id, kind === 'confirmLate');
      if (result.ok) setDialog(null);
      else if (isKeptCode(result.error.code)) {
        setDialog(null);
        setNotice(result.error.message, result.error.code === 'SAVED_ON_PHONE' ? 'late' : 'taken');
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
  const voiceDose = dialog?.openedBy === 'voice' ? dialog.dose : null;
  const actions: DoseActions = {
    now,
    isWide,
    pendingId: today.pendingId,
    highlightedId: voiceDose?.id ?? null,
    onTake: (dose) =>
      openDialog({ kind: dose.state === 'notConfirmed' ? 'confirmLate' : 'confirm', dose }),
    onSkip: (dose) => openDialog({ kind: 'skip', dose }),
    onUndo: undo,
  };
  const view = buildTodayView(day.doses, filter);
  const isOverview = view.density === 'compact';
  const isBusy = dialog !== null && today.pendingId === dialog.dose.id;
  const hasAsNeeded = (asNeeded.day?.medicines.length ?? 0) > 0;
  const isAsNeededPending = asNeeded.status === 'loading' && !asNeeded.day;

  return (
    <View style={styles.page}>
      <Screen>
        <View style={[styles.content, isOverview && isWide && styles.contentWide]}>
          <View style={styles.top}>
            <TodayHeader displayName={day.profile.displayName} date={now} />
            <OfflineBanner />
            <SyncAttentionList />
            <AccountStatusBanner />
            <CompanionAlertBanner />
            <SupplyLowBanner />
            <ReminderPromptCard hasDoses={day.doses.length > 0} />
            {day.doses.length > 0 && (
              <StatusCounters
                counts={countByBucket(day.doses)}
                filter={filter}
                isWide={isWide}
                onChange={setFilter}
              />
            )}
          </View>
          {notice && (
            <Banner key={notice.message} message={notice.message} tone={notice.tone} onDismiss={() => setNotice(null)} />
          )}
          {actionError && <ActionError message={actionError} />}
          {day.doses.length === 0 ? (
            <NoDosesToday hasAsNeeded={hasAsNeeded} isAsNeededPending={isAsNeededPending} />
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
          <AsNeededSection asNeeded={asNeeded} filter={filter} isWide={isWide} onOpenDialog={voice.stop} />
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
            openedBy={dialog.openedBy}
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
      {voice.isAvailable && (
        <VoiceBar
          // Remount per account, so one account's "Got it" never carries to the next.
          key={accountId ?? 'none'}
          accountId={accountId}
          state={voice.state}
          heardName={voiceDose?.medication.name ?? null}
          onStart={voice.start}
          onStop={voice.stop}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1 },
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

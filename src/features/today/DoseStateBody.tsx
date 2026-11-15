import { SymbolView } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Chip } from '@/components/ui/Chip';
import type { DoseView, PendingSync } from '@/data/types';
import { OFFLINE_COPY, pendingLine } from '@/domain/offline-copy';
import { WaitingChip } from '@/features/offline/WaitingChip';
import { formatTime } from '@/lib/format';
import { palette, spacing, type ColorName } from '@/theme';

import type { DoseActions } from './dose-actions';
import {
  actionLabel,
  canConfirmLate,
  lateLabel,
  lateWaitText,
  undoAvailability,
} from './dose-copy';

type DoseStateBodyProps = {
  dose: DoseView;
  actions: DoseActions;
};

const ICON_SIZE = 18;

function CheckLine({ text, tone }: { text: string; tone: ColorName }) {
  return (
    <View style={styles.iconLine}>
      <SymbolView
        name={{ ios: 'checkmark', android: 'check', web: 'check' }}
        size={ICON_SIZE}
        tintColor={palette.light[tone]}
        fallback={null}
      />
      <AppText variant="bodyStrong" tone={tone}>
        {text}
      </AppText>
    </View>
  );
}

function DueButtons({ dose, actions }: DoseStateBodyProps) {
  const isPending = actions.pendingId === dose.id;
  const take = (
    <Button
      label="I took this"
      accessibilityLabel={actionLabel('I took', dose)}
      onPress={() => actions.onTake(dose)}
      isDisabled={isPending}
      style={actions.isWide ? styles.flex : undefined}
    />
  );
  const skip = (
    <Button
      variant="secondary"
      label="Skip this dose"
      accessibilityLabel={actionLabel('Skip', dose)}
      onPress={() => actions.onSkip(dose)}
      isDisabled={isPending}
      style={actions.isWide ? styles.flex : undefined}
    />
  );
  // Wide: side by side with Skip on the left (149). Mobile: stacked, primary first (170).
  return actions.isWide ? (
    <View style={styles.row}>
      {skip}
      {take}
    </View>
  ) : (
    <View style={styles.stack}>
      {take}
      {skip}
    </View>
  );
}

function UndoButton({ dose, actions }: DoseStateBodyProps) {
  const logged = dose.loggedAt ? formatTime(dose.loggedAt) : '';
  return (
    <Button
      label="Undo"
      accessibilityLabel={`Undo ${dose.medication.name}, logged at ${logged}`}
      onPress={() => actions.onUndo(dose)}
      isBusy={actions.pendingId === dose.id}
      icon={
        <SymbolView
          name={{ ios: 'arrow.uturn.backward', android: 'undo', web: 'undo' }}
          size={ICON_SIZE}
          tintColor={palette.light.onPrimary}
          fallback={null}
        />
      }
    />
  );
}

/**
 * A confirm or skip only on this phone (it-11 Step 9): "Waiting to sync", never the "saved"
 * tick. Undo stays while the confirmation still counts as recent and was never sent.
 */
function PendingBody({ dose, actions, pending }: DoseStateBodyProps & { pending: PendingSync }) {
  return (
    <View style={styles.stack}>
      <WaitingChip />
      <AppText tone="lateStrong">{pendingLine(pending)}</AppText>
      {/* Once a send was tried, Undo has to wait for Medify's answer (it-11 D7). */}
      {dose.state === 'loggedRecently' && pending.canUndo && (
        <View style={styles.undoRow}>
          <UndoButton dose={dose} actions={actions} />
        </View>
      )}
      {dose.state === 'loggedRecently' && !pending.canUndo && (
        <AppText tone="textMuted">{OFFLINE_COPY.syncPending}</AppText>
      )}
    </View>
  );
}

/** The body of a detailed dose card for each of the states in D2 (mockup 175). */
export function DoseStateBody({ dose, actions }: DoseStateBodyProps) {
  if (dose.pendingSync) return <PendingBody dose={dose} actions={actions} pending={dose.pendingSync} />;
  const logged = dose.loggedAt ? formatTime(dose.loggedAt) : '';
  const wait = lateWaitText(dose, actions.now);
  switch (dose.state) {
    case 'notYetOpen':
      return <AppText tone="textMuted">You can confirm this from {formatTime(dose.opensAt)}.</AppText>;
    case 'due':
      return <DueButtons dose={dose} actions={actions} />;
    case 'guardBlocked': {
      const at = dose.blockedByLoggedAt ? formatTime(dose.blockedByLoggedAt) : '';
      return (
        <AppText tone="textMuted">
          You logged {dose.medication.name} at {at}. You do not need to take this again right now.
        </AppText>
      );
    }
    case 'loggedRecently':
      return (
        <View style={styles.stack}>
          <CheckLine text={`You logged this at ${logged}`} tone="takenStrong" />
          <AppText tone="takenStrong">You do not need to take this again right now.</AppText>
          <View style={styles.undoRow}>
            <UndoButton dose={dose} actions={actions} />
            <AppText tone="takenStrong">{undoAvailability(dose)}</AppText>
          </View>
        </View>
      );
    case 'confirmed':
      return <CheckLine text={`Taken at ${logged}`} tone="takenStrong" />;
    case 'skipped':
      return <AppText tone="skippedStrong">— You chose to skip this dose</AppText>;
    case 'notConfirmed':
      return (
        <View style={styles.stack}>
          <AppText variant="bodyStrong" tone="alertStrong">
            Not confirmed in time
          </AppText>
          {dose.companionNotifiedAt && (
            <AppText tone="textMuted">
              Your companion was told at {formatTime(dose.companionNotifiedAt)}.
            </AppText>
          )}
          {wait && <AppText tone="textMuted">{wait}</AppText>}
          {canConfirmLate(dose, actions.now) && (
            <Button
              variant="secondary"
              label="I took this late"
              accessibilityLabel={lateLabel(dose)}
              onPress={() => actions.onTake(dose)}
              isDisabled={actions.pendingId === dose.id}
            />
          )}
        </View>
      );
    case 'confirmedLate':
      return (
        <View style={styles.stack}>
          <CheckLine text={`Taken at ${logged}`} tone="lateStrong" />
          <Chip label="Confirmed late" tone="late" isOutlined />
          <AppText tone="lateStrong">
            {dose.companionNotifiedAt
              ? 'Your companion had already been told.'
              : 'This dose was confirmed after its time had passed.'}
          </AppText>
        </View>
      );
  }
}

const styles = StyleSheet.create({
  iconLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  stack: { gap: spacing.sm },
  row: { flexDirection: 'row', gap: spacing.md },
  flex: { flex: 1 },
  undoRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.md },
});

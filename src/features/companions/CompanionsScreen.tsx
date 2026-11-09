import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { Pairing } from '@/data/companion-types';
import { pairingDialogCopy, resumedMessage, type PairingAction } from '@/domain/companion-copy';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { maskPhone } from '@/lib/phone';
import { layout, spacing } from '@/theme';

import { AcceptRequestDialog } from './AcceptRequestDialog';
import { CompanionAlertBanner } from './CompanionAlertBanner';
import { IncomingRequestCard } from './IncomingRequestCard';
import { InviteForm } from './InviteForm';
import { MyCompanionCard } from './MyCompanionCard';
import { OutgoingRequestCard } from './OutgoingRequestCard';
import { PairingActionDialog } from './PairingActionDialog';
import { useCompanions } from './use-companions';
import { usePairingActions } from './use-pairing-actions';

type DialogState =
  | { kind: 'action'; action: PairingAction; pairing: Pairing; name: string }
  | { kind: 'accept'; pairing: Pairing }
  | null;

const OVERVIEW_POLL_MS = 60_000;

const INTRO =
  "A companion is told when a scheduled dose is not confirmed in time, so they can check in with you. They can see your medicines, your schedule and your dose record, but can't change anything. You can pause or end the arrangement at any time. They aren't sent a message when you do, but their list shows it.";

/** Companions (163 top / 181): your companion, your request, requests to you, and the ask form. */
export function CompanionsScreen() {
  const { status, overview, errorMessage, reload } = useCompanions();
  const actions = usePairingActions();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const { myCompanion, myRequest, incoming, lookingOutFor } = overview;

  // A cancelled request produces no event for the invitee (RLS hides the row once it stops
  // being 'invited'), so refresh on focus and every minute while this screen is open.
  useFocusEffect(
    useCallback(() => {
      void reload();
      const timer = setInterval(() => void reload(), OVERVIEW_POLL_MS);
      return () => clearInterval(timer);
    }, [reload]),
  );

  const open = (next: DialogState) => {
    setDialogError(null);
    setDialog(next);
  };
  const openAction = (action: PairingAction, pairing: Pairing, name: string) =>
    open({ kind: 'action', action, pairing, name });

  const confirm = async () => {
    if (!dialog) return;
    const { pairing } = dialog;
    const result =
      dialog.kind === 'accept'
        ? await actions.respond(pairing, true)
        : dialog.action === 'pause'
          ? await actions.pause(pairing)
          : dialog.action === 'decline'
            ? await actions.respond(pairing, false)
            : await actions.end(pairing);
    if (result.ok) return setDialog(null);
    if (!result.error.message) return; // a second tap while the first is in flight
    if (result.error.code === 'DONE_NOT_REFRESHED') {
      setDialog(null);
      return setBanner(result.error.message);
    }
    setDialogError(result.error.message);
  };

  const resume = async (pairing: Pairing) => {
    const result = await actions.resume(pairing);
    if (result.ok) setBanner(resumedMessage(pairing.counterpartName ?? 'your companion'));
    else if (result.error.message) setBanner(result.error.message);
  };

  const invite = async (phone: string) => {
    const result = await repositories.companions.invite(phone);
    if (result.ok) void reload();
    return result;
  };

  const isFirstLoad = status === 'loading' && !myCompanion && !myRequest && incoming.length === 0;
  const peopleLabel = lookingOutFor.length > 0 ? `People you look out for (${lookingOutFor.length}) →` : 'People you look out for →';

  const body = () => {
    if (isFirstLoad) return <TodaySkeleton />;
    if (status === 'error' && errorMessage) {
      return <TodayError message={errorMessage} onRetry={() => void reload()} />;
    }
    return (
      <>
        <MyCompanionCard
          pairing={myCompanion}
          isBusy={myCompanion !== null && actions.busyId === myCompanion.id}
          onPause={(p) => openAction('pause', p, p.counterpartName ?? 'your companion')}
          onResume={resume}
          onEnd={(p) => openAction('end', p, p.counterpartName ?? 'your companion')}
        />
        {myRequest && (
          <OutgoingRequestCard
            request={myRequest}
            onCancel={(r) => openAction('cancelRequest', r, maskPhone(r.invitedPhone ?? ''))}
          />
        )}
        {incoming.map((request) => (
          <IncomingRequestCard
            key={request.id}
            request={request}
            isBusy={actions.busyId === request.id}
            onDecline={(r) => openAction('decline', r, r.counterpartName ?? 'this person')}
            onAccept={(r) => open({ kind: 'accept', pairing: r })}
          />
        ))}
        <InviteForm
          invite={invite}
          companionName={myCompanion?.counterpartName ?? null}
          requestPhone={myRequest?.status === 'invited' ? maskPhone(myRequest.invitedPhone ?? '') : null}
        />
      </>
    );
  };

  const isBusy = dialog !== null && actions.busyId === dialog.pairing.id;
  return (
    <Screen>
      <View style={styles.column}>
        <View style={styles.header}>
          <AppText variant="display" accessibilityRole="header">
            Companions
          </AppText>
          <Button variant="ghost" label={peopleLabel} onPress={() => router.push('/companions/people')} />
        </View>
        <AppText tone="textMuted">{INTRO}</AppText>
        <CompanionAlertBanner />
        {banner && <Banner key={banner} message={banner} onDismiss={() => setBanner(null)} />}
        {body()}
      </View>
      {dialog?.kind === 'action' && (
        <PairingActionDialog
          copy={pairingDialogCopy(dialog.action, dialog.name)}
          isBusy={isBusy}
          errorMessage={dialogError}
          onConfirm={confirm}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'accept' && (
        <AcceptRequestDialog
          pairing={dialog.pairing}
          isBusy={isBusy}
          errorMessage={dialogError}
          respond={() => void confirm()}
          onClose={() => setDialog(null)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.md },
});

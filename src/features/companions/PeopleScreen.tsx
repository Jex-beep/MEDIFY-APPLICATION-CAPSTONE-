import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Banner } from '@/components/ui/Banner';
import { Button } from '@/components/ui/Button';
import { NoticeBox } from '@/components/ui/NoticeBox';
import { Screen } from '@/components/ui/Screen';
import type { Pairing } from '@/data/companion-types';
import { pairingDialogCopy } from '@/domain/companion-copy';
import { TodayError } from '@/features/today/TodayStatus';
import { layout, radii, palette, spacing } from '@/theme';

import { BackLink } from './BackLink';
import { PairingActionDialog } from './PairingActionDialog';
import { PersonRow } from './PersonRow';
import { useCompanions } from './use-companions';
import { usePairingActions } from './use-pairing-actions';

const viewPerson = (p: Pairing) =>
  router.push({ pathname: '/companions/[pairingId]', params: { pairingId: p.id } });

/** People you look out for (163 bottom / 182 left). */
export function PeopleScreen() {
  const { status, overview, errorMessage, unreadCount, reload } = useCompanions();
  const actions = usePairingActions();
  const [leaving, setLeaving] = useState<Pairing | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);
  const people = overview.lookingOutFor;

  const leave = async () => {
    if (!leaving) return;
    const result = await actions.end(leaving);
    if (result.ok) return setLeaving(null);
    if (!result.error.message) return;
    if (result.error.code === 'DONE_NOT_REFRESHED') {
      setLeaving(null);
      return setBanner(result.error.message);
    }
    setDialogError(result.error.message);
  };

  const alertsLabel = unreadCount > 0 ? `Alerts (${unreadCount} new)` : 'Alerts';
  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="Companions" href="/companions" />
        <AppText variant="display" accessibilityRole="header">
          People you look out for
        </AppText>
        <NoticeBox tone="info">
          You&apos;re alerted in Medify and by text message when one of their doses isn&apos;t confirmed in
          time. You can view their medicines, schedule and dose record, but not change them.
        </NoticeBox>
        <Button variant="secondary" label={alertsLabel} onPress={() => router.push('/companions/alerts')} style={styles.alerts} />
        {banner && <Banner key={banner} message={banner} onDismiss={() => setBanner(null)} />}
        {status === 'error' && errorMessage && <TodayError message={errorMessage} onRetry={() => void reload()} />}
        {status !== 'error' && people.length === 0 && (
          <View style={styles.empty}>
            <AppText tone="textMuted">No one has asked you to be their companion yet.</AppText>
          </View>
        )}
        {people.map((p) => (
          <PersonRow
            key={p.id}
            pairing={p}
            isBusy={actions.busyId === p.id}
            onView={viewPerson}
            onEnd={(target) => {
              setDialogError(null);
              setLeaving(target);
            }}
          />
        ))}
      </View>
      {leaving && (
        <PairingActionDialog
          copy={pairingDialogCopy('leave', leaving.counterpartName ?? 'this person')}
          isBusy={actions.busyId === leaving.id}
          errorMessage={dialogError}
          onConfirm={leave}
          onClose={() => setLeaving(null)}
        />
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  alerts: { alignSelf: 'flex-start' },
  empty: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: palette.light.border,
    backgroundColor: palette.light.surface,
  },
});

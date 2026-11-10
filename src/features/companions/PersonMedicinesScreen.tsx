import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { CompanionRepository } from '@/data/repository';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { layout, spacing, touch } from '@/theme';

import { BackLink } from './BackLink';
import { CompanionDoseRow } from './CompanionDoseRow';
import { CompanionMedicineCard } from './CompanionMedicineCard';
import { useCompanions } from './use-companions';
import { usePersonView } from './use-person-view';
import { ViewOnlyNotice } from './ViewOnlyNotice';

type PersonMedicinesScreenProps = {
  pairingId: string;
  /** Injected in tests; the app uses the configured repository. */
  repository?: CompanionRepository;
};

/**
 * A companion's view of someone's medicines and today's doses (164 / 182). View only: no
 * hook, button or route here can confirm, skip, withdraw or change a medicine.
 */
export function PersonMedicinesScreen({ pairingId, repository }: PersonMedicinesScreenProps) {
  const { state, retry } = usePersonView(pairingId, repository);
  const { overview } = useCompanions();
  const knownName =
    state.status === 'ready'
      ? state.view.name
      : (overview.lookingOutFor.find((p) => p.id === pairingId)?.counterpartName ?? null);
  const name = knownName ?? 'this person';
  const now = repositories.clock.now();

  const body = () => {
    switch (state.status) {
      case 'loading':
        return <TodaySkeleton />;
      case 'error':
        return <TodayError message={state.message} onRetry={retry} />;
      case 'accessLost':
        return (
          <View style={styles.lost}>
            <AppText variant="bodyStrong" role="alert">
              You can no longer see {name}&apos;s medicines. They may have paused or ended the arrangement, or their
              account isn&apos;t active.
            </AppText>
            <Button label="Back to people" onPress={() => router.replace('/companions/people')} />
          </View>
        );
      case 'ready':
        return (
          <>
            <PressableScale
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/companions/record/[pairingId]', params: { pairingId } })}
              style={styles.recordLink}>
              <AppText variant="label" tone="primary">
                See {state.view.name}&apos;s dose record ›
              </AppText>
            </PressableScale>
            <ViewOnlyNotice />
            <View style={styles.list}>
              {state.view.medicines.map((m) => (
                <CompanionMedicineCard key={m.id} medicine={m} now={now} />
              ))}
            </View>
            <AppText variant="title" accessibilityRole="header">
              Today
            </AppText>
            {state.view.doses.length === 0 ? (
              <AppText tone="textMuted">{state.view.name} has no doses scheduled today.</AppText>
            ) : (
              <View>
                {state.view.doses.map((d) => (
                  <CompanionDoseRow key={d.id} dose={d} />
                ))}
              </View>
            )}
          </>
        );
    }
  };

  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="People you look out for" href="/companions/people" />
        <AppText variant="display" accessibilityRole="header">
          {knownName ? `${knownName}'s medicines` : 'Medicines'}
        </AppText>
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  list: { gap: spacing.md },
  lost: { gap: spacing.lg, alignItems: 'flex-start' },
  recordLink: { minHeight: touch.min, justifyContent: 'center', alignSelf: 'flex-start' },
});

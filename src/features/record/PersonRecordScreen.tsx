import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { SegmentedControl } from '@/components/ui/SegmentedControl';
import { repositories } from '@/data';
import type { RecordContext, RecordScope } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { accessLostMessage } from '@/data/supabase/record-errors';
import { BackLink } from '@/features/companions/BackLink';
import { useCompanions } from '@/features/companions/use-companions';
import { ViewOnlyNotice } from '@/features/companions/ViewOnlyNotice';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { useLayout } from '@/hooks/use-layout';
import { layout, spacing } from '@/theme';

import { HistoryFilters } from './HistoryFilters';
import { HistoryList } from './HistoryList';
import { RecordSummaryBody } from './RecordSummaryBody';
import { PERIOD_OPTIONS, periodLabel, periodRange, type PeriodMode } from './RecordScreen';
import { useHistory } from './use-history';
import { useRecordRead } from './use-record-read';
import { useRecordSummary } from './use-record-summary';

type PersonRecordScreenProps = {
  pairingId: string;
  /** Injected in tests; the app uses the configured repository. */
  repository?: RecordRepository;
};

function AccessLost({ name }: { name: string }) {
  return (
    <View style={styles.lost}>
      <AppText variant="bodyStrong" role="alert">
        {accessLostMessage(name)}
      </AppText>
      <Button label="Back to people" onPress={() => router.replace('/companions/people')} />
    </View>
  );
}

function PersonRecord({ scope, context, repo }: { scope: RecordScope; context: RecordContext; repo: RecordRepository }) {
  const [mode, setMode] = useState<PeriodMode>('week');
  const range = periodRange(mode, context.localToday);
  const summary = useRecordSummary(scope, range, repo);
  const history = useHistory(scope, context.localToday, repo);
  const { isWide } = useLayout();
  if (summary.state.status === 'accessLost' || history.loaded.status === 'accessLost') {
    return <AccessLost name={context.displayName} />;
  }
  return (
    <>
      <ViewOnlyNotice />
      <SegmentedControl label="Period" options={PERIOD_OPTIONS} value={mode} onChange={setMode} />
      <AppText tone="textMuted">{periodLabel(range, context.localToday)}</AppText>
      <RecordSummaryBody state={summary.state} onRetry={summary.reload} />
      <AppText variant="title" accessibilityRole="header">
        Dose history
      </AppText>
      <HistoryFilters history={history} medicines={context.medicines} today={context.localToday} />
      <HistoryList history={history} isWide={isWide} />
    </>
  );
}

/**
 * A companion's view-only dose record (FR-25): summary and history. No export, compare,
 * patterns, missed-dose report or trend; nothing here can change anything.
 */
export function PersonRecordScreen({ pairingId, repository = repositories.record }: PersonRecordScreenProps) {
  const scope: RecordScope = { kind: 'companion', pairingId };
  // An empty id (rejected by the route) is never looked up.
  const context = useRecordRead(repository, `context|${pairingId}`, pairingId ? () => repository.context(scope) : null);
  const { overview } = useCompanions();
  const knownName =
    context.state.status === 'ready'
      ? context.state.data.displayName
      : (overview.lookingOutFor.find((p) => p.id === pairingId)?.counterpartName ?? null);
  const name = knownName ?? 'this person';
  const isLost = pairingId === '' || context.state.status === 'accessLost';

  const body = () => {
    if (isLost) return <AccessLost name={name} />;
    if (context.state.status === 'loading') return <TodaySkeleton />;
    if (context.state.status !== 'ready') return <TodayError message={context.state.message} onRetry={context.reload} />;
    return <PersonRecord scope={scope} context={context.state.data} repo={repository} />;
  };

  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label={knownName ? `${knownName}'s medicines` : 'People you look out for'}
          href={pairingId ? { pathname: '/companions/[pairingId]', params: { pairingId } } : '/companions/people'} />
        <AppText variant="display" accessibilityRole="header">
          {knownName ? `${knownName}'s dose record` : 'Dose record'}
        </AppText>
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
  lost: { gap: spacing.lg, alignItems: 'flex-start' },
});

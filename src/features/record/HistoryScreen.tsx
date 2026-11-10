import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { RecordContext } from '@/data/record-types';
import type { RecordRepository } from '@/data/repository';
import { BackLink } from '@/features/companions/BackLink';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { useLayout } from '@/hooks/use-layout';
import { layout, spacing } from '@/theme';

import { HistoryFilters } from './HistoryFilters';
import { HistoryList } from './HistoryList';
import { useHistory } from './use-history';
import { useRecordContext } from './use-record-context';

const SELF = { kind: 'self' } as const;

function History({ context, repo }: { context: RecordContext; repo: RecordRepository }) {
  const history = useHistory(SELF, context.localToday, repo);
  const { isWide } = useLayout();
  return (
    <>
      <HistoryFilters history={history} medicines={context.medicines} today={context.localToday} />
      <HistoryList history={history} isWide={isWide} />
    </>
  );
}

/** Dose history (158, 179): every decided dose, with search, filters, sort and paging. */
export function HistoryScreen({ repository = repositories.record }: { repository?: RecordRepository }) {
  const context = useRecordContext(SELF, repository);
  const body = () => {
    if (context.state.status === 'loading') return <TodaySkeleton />;
    if (context.state.status !== 'ready') return <TodayError message={context.state.message} onRetry={context.reload} />;
    return <History context={context.state.data} repo={repository} />;
  };
  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="Your record" href="/record" />
        <AppText variant="display" accessibilityRole="header">
          Dose history
        </AppText>
        <AppText tone="textMuted">Every scheduled dose, with what happened to it.</AppText>
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
});

import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { radii, spacing } from '@/theme';

import { HistoryRowItem, HistoryTableHeader } from './HistoryRowItem';
import type { useHistory } from './use-history';

type HistoryListProps = {
  history: ReturnType<typeof useHistory>;
  isWide: boolean;
};

export const NO_MATCH = 'No doses match. Try another medicine, status or date range.';

/** The rows, "Showing 25 of 52 doses", "Show more", and the empty and error states. */
export function HistoryList({ history, isWide }: HistoryListProps) {
  const { loaded } = history;
  if (loaded.status === 'loading') return <TodaySkeleton />;
  if (loaded.status !== 'ready' && loaded.rows.length === 0) {
    return <TodayError message={loaded.message ?? ''} onRetry={history.retry} />;
  }
  if (loaded.rows.length === 0) {
    return (
      <View style={styles.empty}>
        <AppText>{history.hasFilters ? NO_MATCH : 'No doses have been decided in these dates yet.'}</AppText>
        {history.hasFilters && <Button label="Clear filters" variant="secondary" onPress={history.clearFilters} />}
      </View>
    );
  }
  const hasMore = loaded.rows.length < loaded.total;
  return (
    <View style={styles.list}>
      <View style={isWide ? styles.table : styles.cards}>
        {isWide && <HistoryTableHeader />}
        {loaded.rows.map((row) => (
          <HistoryRowItem key={row.id} row={row} isWide={isWide} />
        ))}
      </View>
      {loaded.message && (
        <AppText tone="alertStrong" role="alert">
          {loaded.message}
        </AppText>
      )}
      <AppText tone="textMuted" accessibilityLiveRegion="polite">
        Showing {loaded.rows.length} of {loaded.total} {loaded.total === 1 ? 'dose' : 'doses'}
      </AppText>
      {hasMore && (
        <Button label="Show more" variant="secondary" isBusy={history.isLoadingMore} onPress={history.showMore} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: spacing.md },
  table: { borderRadius: radii.md, overflow: 'hidden' },
  cards: { gap: spacing.sm },
  empty: { gap: spacing.md, alignItems: 'flex-start' },
});

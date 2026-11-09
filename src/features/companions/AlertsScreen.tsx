import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { Notice } from '@/data/companion-types';
import { TodayError } from '@/features/today/TodayStatus';
import { layout, spacing } from '@/theme';

import { BackLink } from './BackLink';
import { NoticeCard } from './NoticeCard';
import { unreadNotices, useCompanions } from './use-companions';

const NO_IDS: ReadonlySet<string> = new Set();

/** Alerts: the in-app inbox, newest first (172, 173, 174). Seen alerts are marked read. */
export function AlertsScreen() {
  const { notices, overview, status, errorMessage, reload } = useCompanions();
  // Unread on arrival keep their "New" label for the rest of this visit.
  const [seenNew, setSeenNew] = useState<ReadonlySet<string>>(NO_IDS);

  useFocusEffect(
    useCallback(() => {
      const unread = unreadNotices(notices).map((n) => n.id);
      if (unread.length > 0) {
        setSeenNew((prev) => new Set([...prev, ...unread]));
        // Best effort: an unread mark that fails is retried on the next visit.
        repositories.notices.markRead(unread).catch(() => undefined);
      }
    }, [notices]),
  );
  useFocusEffect(useCallback(() => () => setSeenNew(NO_IDS), []));

  const viewable = (notice: Notice) =>
    overview.lookingOutFor.find((p) => p.id === notice.pairingId && p.status === 'active' && p.isCounterpartActive);
  const now = repositories.clock.now();

  return (
    <Screen>
      <View style={styles.column}>
        <BackLink label="Companions" href="/companions" />
        <AppText variant="display" accessibilityRole="header">
          Alerts
        </AppText>
        {status === 'error' && errorMessage && <TodayError message={errorMessage} onRetry={() => void reload()} />}
        {notices.length === 0 && status !== 'error' && <AppText tone="textMuted">You have no alerts.</AppText>}
        {notices.map((notice) => {
          const pairing = viewable(notice);
          return (
            <NoticeCard
              key={notice.id}
              notice={notice}
              now={now}
              isNew={notice.readAt === null || seenNew.has(notice.id)}
              onViewPerson={
                pairing
                  ? () => router.push({ pathname: '/companions/[pairingId]', params: { pairingId: pairing.id } })
                  : undefined
              }
            />
          );
        })}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
});

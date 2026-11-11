import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import type { AdminRepository } from '@/data/admin/admin-repository';
import type { Clock } from '@/data/repository';
import { ADMIN_COPY } from '@/domain/admin-format';
import { useLayout } from '@/hooks/use-layout';
import { spacing } from '@/theme';

import { AuditFilters } from './AuditFilters';
import { AuditTable } from './AuditTable';
import { useAuditLog } from './use-audit-log';

type AuditLogScreenProps = {
  repository?: AdminRepository;
  clock?: Clock;
};

/** Audit log (167): every administrator action, newest first, in the administrator's time. */
export function AuditLogScreen({ repository = repositories.admin, clock = repositories.clock }: AuditLogScreenProps) {
  const { isWide } = useLayout();
  const log = useAuditLog(repository, clock);
  return (
    <Screen>
      <AppText variant="title" accessibilityRole="header">
        {ADMIN_COPY.auditTitle}
      </AppText>
      <AppText tone="textMuted">{ADMIN_COPY.auditSubtitle}</AppText>
      <AuditFilters log={log} />
      {log.error && (
        <AppText tone="alertStrong" role="alert">
          {log.error}
        </AppText>
      )}
      {!log.error && !log.isLoading && log.rows.length === 0 && (
        <AppText tone="textMuted" role="status">
          {ADMIN_COPY.auditEmpty}
        </AppText>
      )}
      {log.rows.length > 0 && <AuditTable rows={log.rows} isWide={isWide} />}
      {log.rows.length < log.total && (
        <View style={styles.more}>
          <Button variant="secondary" label="Show more" onPress={log.showMore} isBusy={log.isLoading} />
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  more: { alignSelf: 'flex-start', gap: spacing.sm },
});

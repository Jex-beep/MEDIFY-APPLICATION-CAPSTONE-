import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Screen } from '@/components/ui/Screen';
import { repositories } from '@/data';
import { TodayError, TodaySkeleton } from '@/features/today/TodayStatus';
import { useLayout } from '@/hooks/use-layout';
import { layout, spacing } from '@/theme';

import { SupplyCard } from './SupplyCard';
import { SupplyEmpty } from './SupplyEmpty';
import { useSupply } from './use-supply';

const SUBTITLE =
  'Medify counts down as you confirm each dose, and tells you before a medicine runs out.';
const LOAD_ERROR = 'We could not reach Medify. Check your internet connection and try again.';

/** Supply (155 / 156 / 179): one card per current medicine, low and out first. */
export function SupplyScreen() {
  const { status, items, errorMessage, reload } = useSupply();
  const { isWide } = useLayout();
  const recordCount = (id: string, count: number) => repositories.supply.recordCount(id, count);
  const setThreshold = (id: string, days: number) => repositories.supply.setThreshold(id, days);

  const body = () => {
    if (status === 'loading' && items.length === 0) return <TodaySkeleton />;
    if (status === 'error' && items.length === 0) {
      return <TodayError message={errorMessage ?? LOAD_ERROR} onRetry={() => void reload()} />;
    }
    if (items.length === 0) return <SupplyEmpty />;
    return (
      <>
        {status === 'error' && (
          <TodayError message={errorMessage ?? LOAD_ERROR} onRetry={() => void reload()} />
        )}
        {items.map((item) => (
          <SupplyCard
            key={item.medicationId}
            item={item}
            isWide={isWide}
            recordCount={recordCount}
            setThreshold={setThreshold}
          />
        ))}
      </>
    );
  };

  return (
    <Screen>
      <View style={styles.column}>
        <AppText variant="display" accessibilityRole="header">
          Your supply
        </AppText>
        <AppText tone="textMuted">{SUBTITLE}</AppText>
        {body()}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: layout.singleColumn, alignSelf: 'center', gap: spacing.lg },
});

import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { formatLongDate } from '@/lib/format';
import { spacing } from '@/theme';

type MedicinesHeaderProps = {
  now: Date;
  isWide: boolean;
  onAdd: () => void;
  /** Hidden when the empty state already offers "Add a medicine". */
  hasAddButton?: boolean;
};

/** "Your medicines" with the date and "Add a medicine" (right on wide, full width on mobile). */
export function MedicinesHeader({ now, isWide, onAdd, hasAddButton = true }: MedicinesHeaderProps) {
  return (
    <View style={[styles.header, isWide && styles.headerWide]}>
      <View style={styles.title}>
        <AppText variant="display" accessibilityRole="header">
          Your medicines
        </AppText>
        <AppText tone="textMuted">{formatLongDate(now)}</AppText>
      </View>
      {hasAddButton && <Button label="Add a medicine" onPress={onAdd} />}
    </View>
  );
}

const styles = StyleSheet.create({
  header: { gap: spacing.lg },
  headerWide: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { flexShrink: 1 },
});

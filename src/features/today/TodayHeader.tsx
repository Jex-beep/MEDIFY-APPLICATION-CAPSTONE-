import { View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { formatLongDate } from '@/lib/format';

type TodayHeaderProps = {
  displayName: string;
  date: Date;
};

/** "Today, Rosa" and the long date. */
export function TodayHeader({ displayName, date }: TodayHeaderProps) {
  return (
    <View>
      <AppText variant="display" accessibilityRole="header">
        Today, {displayName}
      </AppText>
      <AppText tone="textMuted">{formatLongDate(date)}</AppText>
    </View>
  );
}

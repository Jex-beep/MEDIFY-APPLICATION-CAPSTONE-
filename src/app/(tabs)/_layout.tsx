import { TabList, TabSlot, Tabs, TabTrigger } from 'expo-router/ui';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/shell/AppHeader';
import { NAV_ITEMS } from '@/components/shell/nav-items';
import { TabButton } from '@/components/shell/TabButton';
import { AccountStatusDialog } from '@/features/auth/AccountStatusDialog';
import { useLayout } from '@/hooks/use-layout';
import { palette, spacing } from '@/theme';

export default function TabsLayout() {
  const { isWide } = useLayout();
  const insets = useSafeAreaInsets();

  // TabList must be an immediate child of Tabs and define every tab.
  const triggers = NAV_ITEMS.map((item) => (
    <TabTrigger key={item.name} name={item.name} href={item.href} asChild>
      <TabButton label={item.label} icon={item.icon} isWide={isWide} />
    </TabTrigger>
  ));

  if (isWide) {
    return (
      <Tabs style={styles.root}>
        <AppHeader />
        <TabList style={styles.topList} accessibilityRole="tablist">
          {triggers}
        </TabList>
        <TabSlot style={styles.slot} />
        <AccountStatusDialog />
      </Tabs>
    );
  }

  return (
    <Tabs style={styles.root}>
      <AppHeader />
      <TabSlot style={styles.slot} />
      <TabList
        style={[styles.bottomList, { paddingBottom: insets.bottom }]}
        accessibilityRole="tablist">
        {triggers}
      </TabList>
      <AccountStatusDialog />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  slot: { flex: 1 },
  topList: {
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    backgroundColor: palette.light.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: palette.light.border,
  },
  bottomList: {
    justifyContent: 'space-around',
    backgroundColor: palette.light.headerBg,
    borderTopWidth: 1,
    borderTopColor: palette.light.border,
  },
});

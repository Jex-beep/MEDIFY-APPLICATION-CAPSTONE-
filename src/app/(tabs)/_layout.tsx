import { TabList, TabSlot, Tabs, TabTrigger } from 'expo-router/ui';
import { StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppHeader } from '@/components/shell/AppHeader';
import { NAV_ITEMS } from '@/components/shell/nav-items';
import { TabButton } from '@/components/shell/TabButton';
import { AccountStatusDialog } from '@/features/auth/AccountStatusDialog';
import { CompanionsProvider } from '@/features/companions/CompanionsProvider';
import { useCompanions } from '@/features/companions/use-companions';
import { SupplyProvider } from '@/features/supply/SupplyProvider';
import { useSupply } from '@/features/supply/use-supply';
import { supplyBadgeLabel } from '@/domain/supply-copy';
import { useLayout } from '@/hooks/use-layout';
import { palette, spacing } from '@/theme';

export default function TabsLayout() {
  return (
    <CompanionsProvider>
      <SupplyProvider>
        <TabsShell />
      </SupplyProvider>
    </CompanionsProvider>
  );
}

function TabsShell() {
  const { isWide } = useLayout();
  const insets = useSafeAreaInsets();
  const { unreadCount, incomingCount } = useCompanions();
  const companionsBadge = unreadCount + incomingCount;
  const { lowCount } = useSupply();
  const badgeFor = (name: string) => {
    if (name === 'companions') return { badgeCount: companionsBadge };
    if (name === 'supply') return { badgeCount: lowCount, badgeLabel: supplyBadgeLabel(lowCount) };
    return { badgeCount: 0 };
  };

  // TabList must be an immediate child of Tabs and define every tab. My Account (it-7 D5) is a
  // tab route with a hidden trigger, so the header and tab bar stay and no tab is highlighted.
  const accountTrigger = <TabTrigger key="account" name="account" href="/account" style={styles.hidden} />;
  const tabTriggers = NAV_ITEMS.map((item) => (
    <TabTrigger key={item.name} name={item.name} href={item.href} asChild>
      <TabButton
        label={item.label}
        icon={item.icon}
        isWide={isWide}
        {...badgeFor(item.name)}
      />
    </TabTrigger>
  ));
  const triggers = [...tabTriggers, accountTrigger];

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
  hidden: { display: 'none' },
  bottomList: {
    justifyContent: 'space-around',
    backgroundColor: palette.light.headerBg,
    borderTopWidth: 1,
    borderTopColor: palette.light.border,
  },
});

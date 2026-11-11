import { router, usePathname, type Href } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { PressableScale } from '@/components/ui/PressableScale';
import { palette, radii, spacing, touch } from '@/theme';

const ITEMS: readonly { href: Href; path: string; label: string }[] = [
  { href: '/admin', path: '/admin', label: 'Accounts' },
  { href: '/admin/audit', path: '/admin/audit', label: 'Audit Log' },
];

/**
 * "Accounts" and "Audit Log" (166 / 167), styled like the wide tabs, with the selected state.
 * Not `<Link asChild>`: expo-router's Slot refuses an array of styles on its child.
 */
export function AdminNav() {
  const pathname = usePathname();
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {ITEMS.map((item) => {
        const isSelected = pathname === item.path;
        return (
          <PressableScale
            key={item.path}
            accessibilityRole="tab"
            accessibilityLabel={item.label}
            accessibilityState={{ selected: isSelected }}
            onPress={() => {
              if (!isSelected) router.navigate(item.href);
            }}
            style={[styles.item, isSelected && styles.selected]}
            pressedStyle={styles.pressed}>
            <AppText variant={isSelected ? 'label' : 'body'} tone={isSelected ? 'text' : 'textMuted'}>
              {item.label}
            </AppText>
          </PressableScale>
        );
      })}
    </View>
  );
}

const c = palette.light;
const INDICATOR = 3;

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: spacing.sm,
    paddingTop: spacing.xs,
    backgroundColor: c.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
  },
  item: {
    minHeight: touch.min,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderBottomWidth: INDICATOR,
    borderBottomColor: 'transparent',
    borderTopLeftRadius: radii.sm,
    borderTopRightRadius: radii.sm,
  },
  selected: { backgroundColor: c.surfaceMuted, borderBottomColor: c.primary },
  pressed: { backgroundColor: c.surfaceMuted },
});

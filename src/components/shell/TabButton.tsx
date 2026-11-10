import type { TabTriggerSlotProps } from 'expo-router/ui';
import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { CountBadge } from '@/components/ui/CountBadge';
import { PressableScale } from '@/components/ui/PressableScale';
import { palette, radii, spacing, touch } from '@/theme';

type TabButtonProps = Omit<TabTriggerSlotProps, 'children'> & {
  label: string;
  icon: SymbolViewProps['name'];
  isWide: boolean;
  /** Unread alerts plus requests (it-4 D14); 0 hides the badge. */
  badgeCount?: number;
  /** Spoken label while the badge shows; default "{label}, {n} new" (it-5: "Supply, 1 need a refill"). */
  badgeLabel?: string;
};

const ICON_SIZE = 24;
const MOBILE_HEIGHT = 56;
const INDICATOR = 3;

/**
 * Tab used inside `TabTrigger asChild`, which passes `isFocused` and the press handlers.
 * Wide: text tab with an underline. Mobile: icon over a 14 pt label with a top bar (D7).
 */
export function TabButton({
  label,
  icon,
  isWide,
  badgeCount = 0,
  badgeLabel,
  isFocused = false,
  ...rest
}: TabButtonProps) {
  const hasBadge = badgeCount > 0;
  const badge = hasBadge ? <CountBadge count={badgeCount} size="sm" /> : null;
  const a11y = {
    accessibilityRole: 'tab' as const,
    accessibilityLabel: hasBadge ? (badgeLabel ?? `${label}, ${badgeCount} new`) : label,
    accessibilityState: { selected: isFocused },
  };

  if (isWide) {
    return (
      <PressableScale
        {...rest}
        {...a11y}
        style={[styles.wide, isFocused && styles.wideActive]}
        pressedStyle={styles.widePressed}>
        <View style={styles.wideContent}>
          <AppText variant={isFocused ? 'label' : 'body'} tone={isFocused ? 'text' : 'textMuted'}>
            {label}
          </AppText>
          {badge}
        </View>
      </PressableScale>
    );
  }

  const tint = isFocused ? palette.light.primary : palette.light.textMuted;
  return (
    <PressableScale {...rest} {...a11y} style={styles.mobile} pressedStyle={styles.mobilePressed}>
      <View style={[styles.indicator, isFocused && styles.indicatorActive]} />
      <View>
        <SymbolView
          name={icon}
          size={ICON_SIZE}
          tintColor={tint}
          fallback={<View style={styles.iconFallback} />}
        />
        {hasBadge && <View style={styles.mobileBadge}>{badge}</View>}
      </View>
      <AppText variant="tabLabel" tone={isFocused ? 'primary' : 'textMuted'} numberOfLines={1}>
        {label}
      </AppText>
    </PressableScale>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  wide: {
    minHeight: touch.min,
    paddingHorizontal: spacing.lg,
    justifyContent: 'center',
    borderBottomWidth: INDICATOR,
    borderBottomColor: 'transparent',
    borderTopLeftRadius: radii.sm,
    borderTopRightRadius: radii.sm,
  },
  wideContent: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  mobileBadge: { position: 'absolute', top: -spacing.sm, left: ICON_SIZE - spacing.sm },
  wideActive: { backgroundColor: c.surfaceMuted, borderBottomColor: c.primary },
  widePressed: { backgroundColor: c.surfaceMuted },
  mobile: {
    // Size each tab to its label and share the spare width equally. At 14 pt the five labels
    // total about 295 px ("Companions" is 86.5 px), so all fit from 320 px up; equal-width
    // tabs (72 px at 360) would cut "Companions" off.
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 'auto',
    minWidth: touch.min,
    paddingHorizontal: 2,
    minHeight: MOBILE_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
    paddingBottom: spacing.xs,
  },
  mobilePressed: { backgroundColor: c.surfaceMuted },
  indicator: {
    position: 'absolute',
    top: 0,
    left: spacing.md,
    right: spacing.md,
    height: INDICATOR,
    borderBottomLeftRadius: INDICATOR,
    borderBottomRightRadius: INDICATOR,
  },
  indicatorActive: { backgroundColor: c.primary },
  iconFallback: { width: ICON_SIZE, height: ICON_SIZE },
});

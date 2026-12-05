import type { TabTriggerSlotProps } from 'expo-router/ui';
import { Platform, StyleSheet, useWindowDimensions, View } from 'react-native';

import { AppIcon, type AppIconName } from '@/components/ui/AppIcon';
import { AppText } from '@/components/ui/AppText';
import { CountBadge } from '@/components/ui/CountBadge';
import { PressableScale } from '@/components/ui/PressableScale';
import { palette, radii, spacing, touch } from '@/theme';

type TabButtonProps = Omit<TabTriggerSlotProps, 'children'> & {
  label: string;
  icon: AppIconName;
  isWide: boolean;
  /** Unread alerts plus requests (it-4 D14); 0 hides the badge. */
  badgeCount?: number;
  /** Spoken label while the badge shows; default "{label}, {n} new" (it-5: "Supply, 1 need a refill"). */
  badgeLabel?: string;
};

const ICON_SIZE = 24;
/** Tab icons grow with the labels, which stop at 1.2 times (it-19 D8), so five tabs fit at 360 dp. */
const ICON_MAX = Math.round(ICON_SIZE * 1.2);
const MOBILE_HEIGHT = 56;
/**
 * Below this window width the five labels only fit at 14 pt, so they stay at the default size
 * whatever the text size (it-19 review); a label is never cut off.
 */
export const TAB_LABEL_FULL_SCALE_FROM = 412;
const IS_NATIVE = Platform.OS !== 'web';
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
  const { width } = useWindowDimensions();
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
        <AppIcon
          name={icon}
          size={ICON_SIZE}
          maxSize={ICON_MAX}
          tintColor={tint}
          fallback={<View style={styles.iconFallback} />}
        />
        {hasBadge && <View style={styles.mobileBadge}>{badge}</View>}
      </View>
      <AppText
        variant="tabLabel"
        tone={isFocused ? 'primary' : 'textMuted'}
        maxScale={width < TAB_LABEL_FULL_SCALE_FROM ? 1 : undefined}
        numberOfLines={1}
        adjustsFontSizeToFit={IS_NATIVE}
        minimumFontScale={IS_NATIVE ? 0.85 : undefined}>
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

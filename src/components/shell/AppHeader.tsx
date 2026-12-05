import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { PressableScale } from '@/components/ui/PressableScale';
import { useLayout } from '@/hooks/use-layout';
import { useProfile } from '@/hooks/use-profile';
import { layout, palette, spacing, touch } from '@/theme';

import { MedifyLogo } from './MedifyLogo';
import { SignOutDialog } from './SignOutDialog';

/**
 * The header's words grow with the text size only this far, so the logo, "My Account" and
 * "Sign out" fit side by side on a 360 dp phone at Extra large (it-19 review).
 */
export const HEADER_TEXT_MAX_SCALE = 1.15;

/** Top bar: logo, account link and sign out (148 desktop, 176 mobile). */
export function AppHeader() {
  const { isWide } = useLayout();
  const profile = useProfile();
  const insets = useSafeAreaInsets();
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);

  const accountLabel = isWide && profile ? profile.displayName : 'My Account';
  // The spoken name starts with the visible words, so voice control can find it (WCAG 2.5.3).
  const accountSpoken = isWide && profile ? `${profile.displayName}, My Account` : 'My Account';
  const signOutLabel = isWide ? 'Sign Out' : 'Sign out';

  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.inner}>
        <View style={styles.title}>
          <MedifyLogo wordmarkMaxScale={HEADER_TEXT_MAX_SCALE} />
        </View>
        <View style={styles.actions}>
          <Link href="/account" asChild>
            <PressableScale
              accessibilityRole="link"
              accessibilityLabel={accountSpoken}
              style={styles.link}>
              <AppText variant="body" tone="textMuted" maxScale={HEADER_TEXT_MAX_SCALE}>
                {accountLabel}
              </AppText>
            </PressableScale>
          </Link>
          <Button
            variant="ghost"
            label={signOutLabel}
            onPress={() => setIsSignOutOpen(true)}
            labelMaxScale={HEADER_TEXT_MAX_SCALE}
            style={styles.signOut}
          />
        </View>
      </View>
      <SignOutDialog isVisible={isSignOutOpen} onClose={() => setIsSignOutOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    backgroundColor: palette.light.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: palette.light.border,
    alignItems: 'center',
  },
  inner: {
    width: '100%',
    maxWidth: layout.maxContent,
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
  // Takes the spare width but never shrinks below the logo, which must not break mid-word;
  // the account link wraps instead.
  title: { flexGrow: 1, flexShrink: 0 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs, flexShrink: 1 },
  link: {
    // The link may wrap at its space ("My / Account"); Sign out never shrinks.
    flexShrink: 1,
    minHeight: touch.min,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
  },
  signOut: { paddingHorizontal: spacing.sm, flexShrink: 0 },
});

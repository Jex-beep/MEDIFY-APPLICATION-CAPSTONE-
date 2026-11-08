import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { PressableScale } from '@/components/ui/PressableScale';
import { useLayout } from '@/hooks/use-layout';
import { useProfile } from '@/hooks/use-profile';
import { layout, palette, spacing, touch } from '@/theme';

import { MedifyLogo } from './MedifyLogo';

/** Top bar: logo, account link and sign out (148 desktop, 176 mobile). */
export function AppHeader() {
  const { isWide } = useLayout();
  const profile = useProfile();
  const insets = useSafeAreaInsets();
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);

  const accountLabel = isWide && profile ? profile.displayName : 'My Account';
  const signOutLabel = isWide ? 'Sign Out' : 'Sign out';

  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.inner}>
        <MedifyLogo />
        <View style={styles.actions}>
          <Link href="/account" asChild>
            <PressableScale
              accessibilityRole="link"
              accessibilityLabel="My Account"
              style={styles.link}>
              <AppText variant="body" tone="textMuted">
                {accountLabel}
              </AppText>
            </PressableScale>
          </Link>
          <Button
            variant="ghost"
            label={signOutLabel}
            onPress={() => setIsSignOutOpen(true)}
            style={styles.signOut}
          />
        </View>
      </View>
      <Dialog
        isVisible={isSignOutOpen}
        onClose={() => setIsSignOutOpen(false)}
        title="Sign out"
        actions={<Button label="OK" onPress={() => setIsSignOutOpen(false)} />}>
        <AppText style={styles.center}>Signing in arrives in the next version of Medify.</AppText>
      </Dialog>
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  link: {
    minHeight: touch.min,
    justifyContent: 'center',
    paddingHorizontal: spacing.sm,
    borderRadius: 8,
  },
  signOut: { paddingHorizontal: spacing.sm },
  center: { textAlign: 'center' },
});

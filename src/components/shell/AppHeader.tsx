import { Link } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { PressableScale } from '@/components/ui/PressableScale';
import { dataSource } from '@/data';
import { useAuth } from '@/features/auth/use-auth';
import { useLayout } from '@/hooks/use-layout';
import { useProfile } from '@/hooks/use-profile';
import { layout, palette, spacing, touch } from '@/theme';

import { MedifyLogo } from './MedifyLogo';

/** Top bar: logo, account link and sign out (148 desktop, 176 mobile). */
export function AppHeader() {
  const { isWide } = useLayout();
  const profile = useProfile();
  const insets = useSafeAreaInsets();
  const { signOut } = useAuth();
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const isMock = dataSource === 'mock';
  const close = () => {
    if (!isSigningOut) setIsSignOutOpen(false);
  };
  const confirmSignOut = async () => {
    if (isSigningOut) return;
    setIsSigningOut(true);
    try {
      // The route guards take the person to Log in once the session has ended.
      await signOut();
    } finally {
      setIsSigningOut(false);
      setIsSignOutOpen(false);
    }
  };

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
      {isMock ? (
        <Dialog
          isVisible={isSignOutOpen}
          onClose={close}
          title="Sign out of Medify?"
          actions={<Button label="OK" onPress={close} />}>
          <AppText style={styles.center}>
            You are using demo data, so there is no account to sign out of.
          </AppText>
        </Dialog>
      ) : (
        <Dialog
          isVisible={isSignOutOpen}
          onClose={close}
          title="Sign out of Medify?"
          actions={
            <>
              <Button variant="ghost" label="Stay signed in" onPress={close} />
              <Button label="Sign out" onPress={confirmSignOut} isBusy={isSigningOut} />
            </>
          }>
          <AppText style={styles.center}>
            You can sign in again with your mobile number and password.
          </AppText>
        </Dialog>
      )}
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

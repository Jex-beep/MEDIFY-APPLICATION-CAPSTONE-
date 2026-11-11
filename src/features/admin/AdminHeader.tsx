import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { SignOutDialog } from '@/components/shell/SignOutDialog';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { useLayout } from '@/hooks/use-layout';
import { layout, palette, spacing } from '@/theme';

/** The administrator's top bar (166 / 167): the logo, "Administrator" and Sign Out. */
export function AdminHeader() {
  const { isWide } = useLayout();
  const insets = useSafeAreaInsets();
  const [isSignOutOpen, setIsSignOutOpen] = useState(false);
  return (
    <View style={[styles.bar, { paddingTop: insets.top }]}>
      <View style={styles.inner}>
        <MedifyLogo />
        <View style={styles.actions}>
          <AppText variant="label">Administrator</AppText>
          <Button
            variant="ghost"
            label={isWide ? 'Sign Out' : 'Sign out'}
            onPress={() => setIsSignOutOpen(true)}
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
  actions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  signOut: { paddingHorizontal: spacing.sm },
});

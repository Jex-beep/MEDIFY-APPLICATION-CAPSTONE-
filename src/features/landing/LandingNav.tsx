import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { Button } from '@/components/ui/Button';
import { layout, palette, spacing } from '@/theme';

import { NAV_LINKS, type SectionId } from './landing-copy';

type LandingNavProps = {
  isWide: boolean;
  onJump: (id: SectionId) => void;
};

/** Top bar (143): logo, section anchors when wide, then Log in and Create account. */
export function LandingNav({ isWide, onJump }: LandingNavProps) {
  return (
    <View role="banner" style={styles.bar}>
      <View style={styles.inner}>
        <MedifyLogo />
        {isWide && (
          <View role="navigation" aria-label="Page sections" style={styles.anchors}>
            {NAV_LINKS.map((link) => (
              <Button key={link.id} variant="ghost" label={link.label} onPress={() => onJump(link.id)} />
            ))}
          </View>
        )}
        <View style={styles.actions}>
          <Button variant="ghost" label="Log in" onPress={() => router.push('/sign-in')} />
          <Button label="Create account" onPress={() => router.push('/create-account')} />
        </View>
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  bar: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: c.headerBg,
    borderBottomWidth: 1,
    borderBottomColor: c.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
  },
  inner: {
    width: '100%',
    maxWidth: layout.maxContent,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  anchors: { flexDirection: 'row', gap: spacing.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});

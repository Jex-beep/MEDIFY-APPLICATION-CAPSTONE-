import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { AppText } from '@/components/ui/AppText';
import { useLayout } from '@/hooks/use-layout';
import { elevation, palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { BrandPanel } from './BrandPanel';

type AuthLayoutProps = {
  title: string;
  subtitle?: string;
  /** Replaces the default heading, e.g. the check icon on "Number confirmed". */
  icon?: ReactNode;
  children: ReactNode;
};

const FORM_MAX = 400;
const TILE_SIZE = 48;

/** Wide (≥900): form panel + brand panel (144/146). Mobile: centred card with the logo (169/170). */
export function AuthLayout({ title, subtitle, icon, children }: AuthLayoutProps) {
  const { isWide } = useLayout();
  const motion = useMotion();
  const centred = !isWide && styles.centre;
  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={[styles.flex, isWide && styles.row]}>
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scroll}
            keyboardShouldPersistTaps="handled">
            <Animated.View entering={motion.fadeIn} style={[styles.form, !isWide && styles.card]}>
              <View style={[styles.heading, !isWide && styles.headingCentred]}>
                {isWide ? <MedifyLogo /> : <MedifyLogo size={TILE_SIZE} hasWordmark={false} />}
                {icon}
                <AppText variant={isWide ? 'display' : 'title'} accessibilityRole="header" style={centred}>
                  {title}
                </AppText>
                {subtitle && (
                  <AppText tone="textMuted" style={centred}>
                    {subtitle}
                  </AppText>
                )}
              </View>
              {children}
            </Animated.View>
          </ScrollView>
          {isWide && <BrandPanel />}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: palette.light.background },
  flex: { flex: 1 },
  row: { flexDirection: 'row' },
  scroll: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.lg },
  form: { width: '100%', maxWidth: FORM_MAX, gap: spacing.lg },
  card: {
    padding: spacing.xl,
    borderRadius: radii.lg,
    backgroundColor: palette.light.surface,
    boxShadow: elevation.card,
  },
  heading: { gap: spacing.sm, marginBottom: spacing.sm },
  headingCentred: { alignItems: 'center' },
  centre: { textAlign: 'center' },
});

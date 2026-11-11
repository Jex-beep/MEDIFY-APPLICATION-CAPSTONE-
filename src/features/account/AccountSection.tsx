import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { elevation, palette, radii, spacing } from '@/theme';

type AccountSectionProps = {
  title: string;
  /** "Delete your account": an alert border and an alert-coloured title (164 / 166). */
  isDanger?: boolean;
  children: ReactNode;
};

/** A titled white card on My Account. */
export function AccountSection({ title, isDanger = false, children }: AccountSectionProps) {
  return (
    <View style={[styles.card, isDanger && styles.danger]}>
      <AppText variant="heading" tone={isDanger ? 'alertStrong' : 'text'} accessibilityRole="header">
        {title}
      </AppText>
      {children}
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  card: {
    gap: spacing.md,
    padding: spacing.lg,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: c.border,
    backgroundColor: c.surface,
    boxShadow: elevation.card,
  },
  danger: { borderColor: c.alertBorder },
});

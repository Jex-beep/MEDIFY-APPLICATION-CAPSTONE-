import type { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { elevation, palette, radii, spacing } from '@/theme';

type SectionCardProps = {
  title: string;
  children: ReactNode;
};

/** A titled white card, as the Companions sections in 163 / 181. */
export function SectionCard({ title, children }: SectionCardProps) {
  return (
    <View style={styles.card}>
      <AppText variant="heading" accessibilityRole="header">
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
});

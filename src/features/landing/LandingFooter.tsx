import { StyleSheet, View } from 'react-native';

import { MedifyLogo } from '@/components/shell/MedifyLogo';
import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { layout, palette, spacing } from '@/theme';

import { copyright, FOOTER, NAV_LINKS, type SectionId } from './landing-copy';

type LandingFooterProps = {
  year: number;
  onJump: (id: SectionId) => void;
};

/** Footer (143): logo, section links, the disclaimer and the project line. No email or phone. */
export function LandingFooter({ year, onJump }: LandingFooterProps) {
  return (
    <View role="contentinfo" style={styles.footer}>
      <View style={styles.inner}>
        <View style={styles.brand}>
          <MedifyLogo />
          <AppText tone="textMuted">{FOOTER.tagline}</AppText>
        </View>
        <View role="navigation" aria-label="Page sections" style={styles.links}>
          {NAV_LINKS.map((link) => (
            <Button key={link.id} variant="ghost" label={link.label} onPress={() => onJump(link.id)} />
          ))}
        </View>
        <View style={styles.notes}>
          <AppText variant="bodyStrong">{FOOTER.disclaimer}</AppText>
          <AppText tone="textMuted">{FOOTER.project}</AppText>
          <AppText tone="textMuted">{copyright(year)}</AppText>
        </View>
      </View>
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  footer: {
    width: '100%',
    alignItems: 'center',
    backgroundColor: c.surfaceMuted,
    borderTopWidth: 1,
    borderTopColor: c.border,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xxl,
  },
  inner: { width: '100%', maxWidth: layout.maxContent, gap: spacing.xl },
  brand: { gap: spacing.sm },
  links: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  notes: { gap: spacing.xs },
});

import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { headingProps } from '@/components/ui/heading';
import { palette, radii, spacing } from '@/theme';

import { HeroIllustration } from './HeroIllustration';
import { HERO } from './landing-copy';

const HERO_SIZE = { fontSize: 40, lineHeight: 48 } as const;
const HERO_SIZE_NARROW = { fontSize: 32, lineHeight: 40 } as const;
const CHECK = 22;

type HeroSectionProps = {
  isWide: boolean;
  /** Content width in px, so the illustration fits. */
  width: number;
  onSeeFeatures: () => void;
};

/** The first screen of the landing page (143): what Medify is, for whom, and two ways in. */
export function HeroSection({ isWide, width, onSeeFeatures }: HeroSectionProps) {
  return (
    <View style={[styles.hero, isWide && styles.heroWide]}>
      <View style={[styles.text, isWide && styles.textWide]}>
        <AppText variant="display" tone="brandDark" style={isWide ? HERO_SIZE : HERO_SIZE_NARROW} {...headingProps(1)}>
          {HERO.headingStart}
          <AppText variant="display" tone="toTakeStrong" style={isWide ? HERO_SIZE : HERO_SIZE_NARROW}>
            {HERO.headingAccent}
          </AppText>
        </AppText>
        <AppText tone="textMuted">{HERO.lead}</AppText>
        <View role="list" style={styles.checklist}>
          {HERO.checklist.map((item) => (
            <View key={item} role="listitem" style={styles.checkItem}>
              <View style={styles.check} aria-hidden>
                <AppText variant="label" tone="onPrimary" aria-hidden>
                  ✓
                </AppText>
              </View>
              <AppText variant="bodyStrong">{item}</AppText>
            </View>
          ))}
        </View>
        <View style={styles.buttons}>
          <Button variant="secondary" label={HERO.seeFeatures} onPress={onSeeFeatures} />
          <Button label={HERO.createAccount} onPress={() => router.push('/create-account')} />
        </View>
      </View>
      <HeroIllustration maxWidth={isWide ? width / 2 : width} />
    </View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  hero: { gap: spacing.xxl, paddingVertical: spacing.xxl },
  heroWide: { flexDirection: 'row', alignItems: 'center' },
  text: { gap: spacing.lg },
  textWide: { flex: 1 },
  checklist: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
  checkItem: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, flexGrow: 1, flexBasis: 200 },
  check: {
    width: CHECK,
    height: CHECK,
    borderRadius: radii.pill,
    backgroundColor: c.takenStrong,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.md },
});

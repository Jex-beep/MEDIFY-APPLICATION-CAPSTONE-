import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/AppText';
import { Button } from '@/components/ui/Button';
import { headingProps } from '@/components/ui/heading';
import { ProgressDots } from '@/components/ui/ProgressDots';
import { markOnboardingSeen, type FlagStorage } from '@/lib/onboarding-flag';
import { onboardingStorage } from '@/lib/onboarding-storage';
import { layout, palette, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { OnboardingArt } from './OnboardingArt';
import { SLIDES, stepText } from './onboarding-copy';

type OnboardingScreenProps = {
  storage?: FlagStorage;
};

/**
 * Three skippable slides before the first Log in (168, it-8 D11). One slide at a time, no
 * swipe needed; each change is announced. Skip and Get started remember it, then go to Log in.
 */
export function OnboardingScreen({ storage = onboardingStorage }: OnboardingScreenProps) {
  const [index, setIndex] = useState(0);
  const motion = useMotion();
  const insets = useSafeAreaInsets();
  const slide = SLIDES[index];
  const total = SLIDES.length;
  const isLast = index === total - 1;
  const isFinishing = useRef(false);

  const goTo = (next: number) => {
    setIndex(next);
    AccessibilityInfo.announceForAccessibility(`${SLIDES[next].title}. ${stepText(next + 1, total)}`);
  };
  const finish = async () => {
    if (isFinishing.current) return;
    isFinishing.current = true;
    await markOnboardingSeen(storage);
    router.replace('/sign-in');
  };

  return (
    <ScrollView
      style={styles.page}
      contentContainerStyle={[styles.content, { paddingTop: insets.top + spacing.xxl, paddingBottom: insets.bottom + spacing.xl }]}>
      <Animated.View key={index} entering={motion.fadeIn} style={styles.slide}>
        <OnboardingArt art={slide.art} />
        <AppText variant="title" tone="brandDark" style={styles.centre} {...headingProps(1)}>
          {slide.title}
        </AppText>
        <AppText tone="textMuted" style={styles.centre}>
          {slide.body}
        </AppText>
      </Animated.View>
      <View style={styles.footer}>
        <ProgressDots step={index + 1} total={total} />
        <AppText style={styles.visuallyHidden}>{stepText(index + 1, total)}</AppText>
        <View style={styles.buttons}>
          <View style={styles.left}>
            {index > 0 && <Button variant="ghost" label="Back" onPress={() => goTo(index - 1)} />}
            {!isLast && (
              <Button variant="ghost" label="Skip" accessibilityLabel="Skip the introduction" onPress={finish} />
            )}
          </View>
          <Button label={isLast ? 'Get started' : 'Next'} onPress={isLast ? finish : () => goTo(index + 1)} />
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.light.surface },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.xl,
    gap: spacing.xxl,
  },
  slide: { width: '100%', maxWidth: layout.singleColumn / 2 + spacing.xxxl, gap: spacing.lg, alignItems: 'center' },
  centre: { textAlign: 'center' },
  footer: { width: '100%', maxWidth: layout.singleColumn / 2 + spacing.xxxl, gap: spacing.sm },
  buttons: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  left: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, flexShrink: 1 },
  // Read by screen readers, not shown: the dots carry the step visually.
  visuallyHidden: { position: 'absolute', width: 1, height: 1, overflow: 'hidden' },
});

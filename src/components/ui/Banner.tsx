import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { AppText } from './AppText';
import { Button } from './Button';

/** 'taken': saved on Medify (the default). 'late': kept, but not on Medify yet (it-11). */
export type BannerTone = 'taken' | 'late';

type BannerProps = {
  message: string;
  onDismiss: () => void;
  tone?: BannerTone;
};

/**
 * Confirmation strip after a change (D10). Stays until dismissed, and is announced politely.
 * Fades in and out (not with reduced motion).
 */
export function Banner({ message, onDismiss, tone = 'taken' }: BannerProps) {
  const motion = useMotion();
  return (
    <Animated.View entering={motion.fadeIn} exiting={motion.fadeOut} style={[styles.banner, toneStyles[tone]]}>
      <View style={styles.text}>
        <AppText tone={tone === 'late' ? 'lateStrong' : 'takenStrong'} accessibilityLiveRegion="polite" role="status">
          {message}
        </AppText>
      </View>
      <Button variant="ghost" label="Dismiss" accessibilityLabel="Dismiss message" onPress={onDismiss} />
    </Animated.View>
  );
}

const c = palette.light;

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
});

const toneStyles = StyleSheet.create({
  taken: { borderColor: c.takenBorder, backgroundColor: c.takenSoft },
  late: { borderColor: c.lateBorder, backgroundColor: c.lateSoft },
});

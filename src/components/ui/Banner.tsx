import { StyleSheet, View } from 'react-native';
import Animated from 'react-native-reanimated';

import { palette, radii, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

import { AppText } from './AppText';
import { Button } from './Button';

type BannerProps = {
  message: string;
  onDismiss: () => void;
};

/**
 * Confirmation strip after a change (D10). Stays until dismissed, and is announced politely.
 * Fades in and out (not with reduced motion).
 */
export function Banner({ message, onDismiss }: BannerProps) {
  const motion = useMotion();
  return (
    <Animated.View entering={motion.fadeIn} exiting={motion.fadeOut} style={styles.banner}>
      <View style={styles.text}>
        <AppText tone="takenStrong" accessibilityLiveRegion="polite" role="status">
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
    borderColor: c.takenBorder,
    backgroundColor: c.takenSoft,
  },
  text: { flexGrow: 1, flexShrink: 1, flexBasis: 200 },
});

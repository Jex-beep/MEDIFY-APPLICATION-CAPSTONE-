import type { ReactNode } from 'react';
import { ScrollView, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';

import { layout, palette, spacing } from '@/theme';
import { useMotion } from '@/theme/motion';

type ScreenProps = {
  children: ReactNode;
};

/** Scrollable page over the cream background, centred at the max content width. */
export function Screen({ children }: ScreenProps) {
  const motion = useMotion();
  return (
    <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
      <Animated.View entering={motion.fadeIn} style={styles.inner}>
        {children}
      </Animated.View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  scroll: { flex: 1, backgroundColor: palette.light.background },
  content: {
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.xl,
    // The tab bar sits below the scroll area, so this only adds breathing room.
    paddingBottom: spacing.xxxl,
  },
  inner: {
    width: '100%',
    maxWidth: layout.maxContent,
    gap: spacing.lg,
  },
});

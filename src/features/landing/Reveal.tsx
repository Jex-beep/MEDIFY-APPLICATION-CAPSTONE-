import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, { useAnimatedStyle, useReducedMotion, useSharedValue, withTiming } from 'react-native-reanimated';

import { easing } from '@/theme/motion';
import { motionTokens } from '@/theme/tokens';

/** How far a section rises as it fades in. */
const REVEAL_RISE = 12;

type RevealProps = {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
};

/**
 * A landing section that rises in once when it mounts (it-8 D10). No scroll listeners, and
 * no movement under reduced motion. Uses an animated style rather than a layout `entering`
 * animation: on web, Reanimated keyframes leave the view absolutely positioned, which
 * collapses the section to zero height.
 */
export function Reveal({ children, style }: RevealProps) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(reduce ? 1 : 0);

  useEffect(() => {
    if (reduce) return;
    progress.value = withTiming(1, { duration: motionTokens.slow, easing });
  }, [progress, reduce]);

  const animated = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateY: (1 - progress.value) * REVEAL_RISE }],
  }));

  return <Animated.View style={[style, reduce ? null : animated]}>{children}</Animated.View>;
}

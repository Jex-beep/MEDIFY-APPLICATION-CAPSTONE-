import { useEffect, type ReactNode } from 'react';
import Animated, {
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

import { motionTokens } from '@/theme/tokens';
import { easing } from '@/theme/motion';

const STEP_SHIFT = 16;

type Props = {
  direction: 'forward' | 'back';
  children: ReactNode;
};

/**
 * Fades and slides a form step in when it mounts (key it by step).
 * Uses an animated style instead of a layout `entering` animation: on web,
 * Reanimated's layout animations can leave the view absolutely positioned,
 * which pulls the step out of the page flow and overlaps the footer.
 */
export function StepTransition({ direction, children }: Props) {
  const reduce = useReducedMotion();
  const progress = useSharedValue(reduce ? 1 : 0);
  const shift = direction === 'forward' ? STEP_SHIFT : -STEP_SHIFT;

  useEffect(() => {
    if (reduce) return;
    progress.value = withTiming(1, { duration: motionTokens.base, easing });
  }, [progress, reduce]);

  const style = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ translateX: (1 - progress.value) * shift }],
  }));

  return <Animated.View style={style}>{children}</Animated.View>;
}

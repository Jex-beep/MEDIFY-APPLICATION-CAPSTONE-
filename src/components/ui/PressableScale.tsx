import { useState, type ReactNode, type Ref } from 'react';
import {
  Pressable,
  StyleSheet,
  type LayoutChangeEvent,
  type PressableProps,
  type StyleProp,
  type HostInstance,
  type ViewStyle,
} from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { palette, touch } from '@/theme';
import { useMotion } from '@/theme/motion';

import { shouldShowFocusRing } from './focus-visible';

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const PRESSED_SCALE = 0.97;
const PRESS_MS = 120;

export type PressableScaleProps = Omit<PressableProps, 'style' | 'children'> & {
  style?: StyleProp<ViewStyle>;
  /** Extra style while pressed (e.g. a darker fill); also the only feedback with reduced motion. */
  pressedStyle?: StyleProp<ViewStyle>;
  children?: ReactNode;
  /** Host ref, e.g. to move focus here after a validation error. */
  hostRef?: Ref<HostInstance>;
};

/**
 * Pressable that scales to 0.97 while pressed (not with reduced motion), draws a focus ring
 * for keyboard focus, and grows its hit area to at least 48 × 48.
 */
export function PressableScale({
  style,
  pressedStyle,
  children,
  hitSlop,
  onPressIn,
  onPressOut,
  onFocus,
  onBlur,
  onLayout,
  hostRef,
  ...rest
}: PressableScaleProps) {
  const motion = useMotion();
  const scale = useSharedValue(1);
  const [isPressed, setIsPressed] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number }>({
    width: touch.min,
    height: touch.min,
  });
  const animatedStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));

  const extraX = Math.max(0, (touch.min - size.width) / 2);
  const extraY = Math.max(0, (touch.min - size.height) / 2);
  const autoHitSlop = { left: extraX, right: extraX, top: extraY, bottom: extraY };

  return (
    <AnimatedPressable
      {...rest}
      ref={hostRef}
      hitSlop={hitSlop ?? autoHitSlop}
      onLayout={(event: LayoutChangeEvent) => {
        const { width, height } = event.nativeEvent.layout;
        if (width !== size.width || height !== size.height) setSize({ width, height });
        onLayout?.(event);
      }}
      onPressIn={(event) => {
        setIsPressed(true);
        if (!motion.reduce) scale.set(withTiming(PRESSED_SCALE, { duration: PRESS_MS }));
        onPressIn?.(event);
      }}
      onPressOut={(event) => {
        setIsPressed(false);
        if (!motion.reduce) scale.set(withTiming(1, { duration: PRESS_MS }));
        onPressOut?.(event);
      }}
      onFocus={(event) => {
        setIsFocused(shouldShowFocusRing());
        onFocus?.(event);
      }}
      onBlur={(event) => {
        setIsFocused(false);
        onBlur?.(event);
      }}
      style={[style, isPressed && pressedStyle, isFocused && styles.focusRing, animatedStyle]}>
      {children}
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  focusRing: {
    outlineColor: palette.light.focusRing,
    outlineStyle: 'solid',
    outlineWidth: 3,
    outlineOffset: 2,
  },
});

import {
  Easing,
  FadeIn,
  FadeOut,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';

import { motionTokens } from './tokens';

export const easing = Easing.out(Easing.cubic);

const fadeIn = FadeIn.duration(motionTokens.base);
const fadeOut = FadeOut.duration(motionTokens.fast);
const layoutTransition = LinearTransition.duration(motionTokens.base);

export type Motion = {
  reduce: boolean;
  fadeIn: typeof fadeIn | undefined;
  fadeOut: typeof fadeOut | undefined;
  layout: typeof layoutTransition | undefined;
  listEnter: typeof fadeIn | undefined;
  listExit: typeof fadeOut | undefined;
};

/** Shared entering/layout animations; all undefined when the user asks for reduced motion. */
export function useMotion(): Motion {
  const reduce = useReducedMotion();
  if (reduce) {
    return {
      reduce,
      fadeIn: undefined,
      fadeOut: undefined,
      layout: undefined,
      listEnter: undefined,
      listExit: undefined,
    };
  }
  return {
    reduce,
    fadeIn,
    fadeOut,
    layout: layoutTransition,
    listEnter: fadeIn,
    listExit: fadeOut,
  };
}

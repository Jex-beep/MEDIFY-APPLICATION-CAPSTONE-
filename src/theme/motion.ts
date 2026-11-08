import {
  Easing,
  FadeIn,
  FadeOut,
  Keyframe,
  LinearTransition,
  useReducedMotion,
} from 'react-native-reanimated';

import { motionTokens } from './tokens';

const DIALOG_IN_MS = 200;

export const easing = Easing.out(Easing.cubic);

const fadeIn = FadeIn.duration(motionTokens.base);
const fadeOut = FadeOut.duration(motionTokens.fast);
const dialogIn = new Keyframe({
  0: { opacity: 0, transform: [{ scale: 0.96 }] },
  100: { opacity: 1, transform: [{ scale: 1 }], easing },
}).duration(DIALOG_IN_MS);
const layoutTransition = LinearTransition.duration(motionTokens.base);

export type Motion = {
  reduce: boolean;
  fadeIn: typeof fadeIn | undefined;
  fadeOut: typeof fadeOut | undefined;
  dialogIn: typeof dialogIn | undefined;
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
      dialogIn: undefined,
      layout: undefined,
      listEnter: undefined,
      listExit: undefined,
    };
  }
  return {
    reduce,
    fadeIn,
    fadeOut,
    dialogIn,
    layout: layoutTransition,
    listEnter: fadeIn,
    listExit: fadeOut,
  };
}

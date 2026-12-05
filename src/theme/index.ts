import {
  elevation,
  layout,
  motionTokens,
  palette,
  radii,
  spacing,
  touch,
  typography,
} from './tokens';

export * from './tokens';

const theme = {
  colors: palette.light,
  spacing,
  radii,
  typography,
  touch,
  layout,
  elevation,
  motion: motionTokens,
} as const;

export type Theme = typeof theme;

/** Light theme only for now; the dark theme is deferred. */
export function useAppTheme(): Theme {
  return theme;
}

export * from './text-scale';
export { TextScaleProvider, useTextScale, type TextScale, type TextSizeStore } from './text-scale-context';

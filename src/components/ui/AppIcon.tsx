import { SymbolView, type SymbolViewProps } from 'expo-symbols';
import type { ReactNode } from 'react';

import { iconSize, useTextScale } from '@/theme';

/** SF Symbol on iOS, Material Symbol on Android and web. */
export type AppIconName = SymbolViewProps['name'];

type AppIconProps = {
  name: AppIconName;
  /** Size at the default text size; it grows with the text, up to 1.6 times (it-19 D8). */
  size: number;
  tintColor: string;
  /** Never larger than this, for an icon inside a fixed box (a checkbox, a tab). */
  maxSize?: number;
  fallback?: ReactNode;
};

/** The one place the app draws a symbol, so every icon follows the text size. */
export function AppIcon({ name, size, tintColor, maxSize, fallback = null }: AppIconProps) {
  const { appScale, systemFontScale } = useTextScale();
  const scaled = iconSize(size, appScale, systemFontScale);
  return (
    <SymbolView
      name={name}
      size={maxSize === undefined ? scaled : Math.min(scaled, maxSize)}
      tintColor={tintColor}
      fallback={fallback}
    />
  );
}

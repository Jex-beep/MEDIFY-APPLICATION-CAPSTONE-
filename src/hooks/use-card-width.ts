import { useState } from 'react';
import type { LayoutChangeEvent } from 'react-native';

import { effectiveWidth, useTextScale } from '@/theme';

export interface CardWidth {
  /** The measured width; 0 until the first layout, so the narrowest layout shows first. */
  width: number;
  /** The width as if text were default size (it-19 D8), for choosing a layout. */
  effective: number;
  onLayout: (event: LayoutChangeEvent) => void;
}

/** A card's own width (not the window's), for layouts that must fit their card (F8, F9). */
export function useCardWidth(): CardWidth {
  const [width, setWidth] = useState(0);
  const { combined } = useTextScale();
  const onLayout = (event: LayoutChangeEvent) => {
    const next = Math.round(event.nativeEvent.layout.width);
    if (next !== width) setWidth(next);
  };
  return { width, effective: effectiveWidth(width, combined), onLayout };
}

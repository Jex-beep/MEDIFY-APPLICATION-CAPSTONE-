import { useWindowDimensions } from 'react-native';

import { layout } from '@/theme';

export interface LayoutInfo {
  isWide: boolean;
  width: number;
}

/** Wide (desktop) layout at 900 px and up. */
export function useLayout(): LayoutInfo {
  const { width } = useWindowDimensions();
  return { isWide: width >= layout.wideBreakpoint, width };
}

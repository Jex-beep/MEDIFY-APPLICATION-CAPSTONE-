import type { TextProps } from 'react-native';

/**
 * Heading semantics with a level (it-8 D10). React Native Web renders `aria-level` on the web;
 * the typings lack it, so it is passed through as a plain prop. Native reads the role as a header.
 */
export function headingProps(level: 1 | 2 | 3): TextProps {
  return { role: 'heading', 'aria-level': level } as unknown as TextProps;
}

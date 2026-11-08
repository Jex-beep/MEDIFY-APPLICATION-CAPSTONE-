import { StyleSheet, Text, type TextProps } from 'react-native';

import { palette, typography, type ColorName, type TypographyVariant } from '@/theme';

export type AppTextProps = TextProps & {
  variant?: TypographyVariant;
  tone?: ColorName;
};

/** Text with a typography variant and a colour token. Defaults to body text. */
export function AppText({ variant = 'body', tone = 'text', style, ...rest }: AppTextProps) {
  return <Text {...rest} style={[variantStyles[variant], toneStyles[tone], style]} />;
}

const variantStyles = StyleSheet.create(typography);

const toneStyles = StyleSheet.create(
  Object.fromEntries(
    Object.entries(palette.light).map(([name, color]) => [name, { color }]),
  ) as Record<ColorName, { color: string }>,
);

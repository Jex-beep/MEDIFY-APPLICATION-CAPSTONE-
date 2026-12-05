import { StyleSheet, Text, type TextProps } from 'react-native';

import {
  maxMultiplier,
  palette,
  scaledType,
  TEXT_SIZE_ORDER,
  typography,
  useTextScale,
  type ColorName,
  type TextSize,
  type TypographyVariant,
} from '@/theme';

export type AppTextProps = TextProps & {
  variant?: TypographyVariant;
  tone?: ColorName;
  /** A lower size cap for this text (app × phone scale), e.g. header and tab labels. */
  maxScale?: number;
};

/**
 * Text with a typography variant and a colour token. Defaults to body text. Follows the
 * device's text size (it-19 D8); the phone's own font scale is added, up to the variant's cap.
 */
export function AppText({
  variant = 'body',
  tone = 'text',
  style,
  maxFontSizeMultiplier,
  maxScale,
  ...rest
}: AppTextProps) {
  const { size } = useTextScale();
  // A capped text is rare (a few labels), so its style is built here; the rest use the tables.
  const typeStyle = maxScale === undefined ? variantStyles[size][variant] : scaledType(variant, size, maxScale);
  const multiplier = maxScale === undefined ? multipliers[size][variant] : maxMultiplier(variant, size, maxScale);
  return (
    <Text
      {...rest}
      maxFontSizeMultiplier={maxFontSizeMultiplier ?? multiplier}
      style={[typeStyle, toneStyles[tone], style]}
    />
  );
}

const VARIANTS = Object.keys(typography) as TypographyVariant[];

// Precomputed per step (R-6): a size change swaps tables, nothing is built per render.
function tableFor<T>(make: (variant: TypographyVariant, size: TextSize) => T) {
  return Object.fromEntries(
    TEXT_SIZE_ORDER.map((size) => [size, Object.fromEntries(VARIANTS.map((v) => [v, make(v, size)]))]),
  ) as Record<TextSize, Record<TypographyVariant, T>>;
}

const variantStyles = Object.fromEntries(
  TEXT_SIZE_ORDER.map((size) => [size, StyleSheet.create(tableFor(scaledType)[size])]),
) as Record<TextSize, Record<TypographyVariant, ReturnType<typeof scaledType>>>;

const multipliers = tableFor(maxMultiplier);

const toneStyles = StyleSheet.create(
  Object.fromEntries(
    Object.entries(palette.light).map(([name, color]) => [name, { color }]),
  ) as Record<ColorName, { color: string }>,
);

// One app-wide text scale (it-19 D8, F10). Pure: no React, no storage.

import { typography, type TypographyVariant } from './tokens';

export type TextSize = 'small' | 'default' | 'large' | 'extraLarge';

/** Smallest to largest, the order the setting lists them in. */
export const TEXT_SIZE_ORDER: readonly TextSize[] = ['small', 'default', 'large', 'extraLarge'];

/** App scale per step. Small stays at 0.9 so body text is never under 14.4. */
export const TEXT_SIZES: Readonly<Record<TextSize, number>> = {
  small: 0.9,
  default: 1,
  large: 1.15,
  extraLarge: 1.3,
};

/** The most the app scale times the phone's own font scale may reach, per variant. */
export const TEXT_SIZE_CAPS: Readonly<Record<TypographyVariant, number>> = {
  body: 2,
  bodyStrong: 2,
  label: 2,
  heading: 1.6,
  title: 1.6,
  display: 1.6,
  counter: 1.6,
  // Five tab labels must still fit side by side at 360 dp.
  tabLabel: 1.2,
};

/** Icons grow with the text, up to this much. */
export const ICON_CAP = 1.6;

/** Layout choices never assume text is more than this much larger. */
const WIDTH_SCALE_CAP = 2;

type TypeStyle = (typeof typography)[TypographyVariant];

/**
 * The cap for one piece of text: the variant's, or a lower one the caller asks for (header
 * and tab labels on a narrow phone, it-19 review). Never below 1, the default size.
 */
export function capFor(variant: TypographyVariant, maxScale?: number): number {
  const cap = TEXT_SIZE_CAPS[variant];
  return maxScale === undefined ? cap : Math.max(1, Math.min(cap, maxScale));
}

/** The app scale this variant actually uses: the step, but never past the cap. */
export function variantScale(variant: TypographyVariant, size: TextSize, maxScale?: number): number {
  return Math.min(TEXT_SIZES[size], capFor(variant, maxScale));
}

/** The variant's font size and line height at this step. */
export function scaledType(variant: TypographyVariant, size: TextSize, maxScale?: number): TypeStyle {
  const base = typography[variant];
  const scale = variantScale(variant, size, maxScale);
  if (scale === 1) return base;
  return { ...base, fontSize: base.fontSize * scale, lineHeight: base.lineHeight * scale };
}

/**
 * `maxFontSizeMultiplier` for the variant at this step: the room left under the cap for the
 * phone's own font scale. Never below 1 (React Native treats values under 1 as "no limit").
 */
export function maxMultiplier(variant: TypographyVariant, size: TextSize, maxScale?: number): number {
  return Math.max(1, capFor(variant, maxScale) / variantScale(variant, size, maxScale));
}

/** What the person finally sees: app scale × the phone's font scale, after the limit. */
export function combinedScale(
  variant: TypographyVariant,
  size: TextSize,
  systemFontScale: number,
  maxScale?: number,
): number {
  return variantScale(variant, size, maxScale) * Math.min(systemFontScale, maxMultiplier(variant, size, maxScale));
}

/** An icon's size: the base, grown with the text, capped at 1.6 times. */
export function iconSize(base: number, appScale: number, systemFontScale: number): number {
  return Math.round(base * Math.min(appScale * systemFontScale, ICON_CAP));
}

/** The width as if the text were default size, for choosing a layout (F8, F9). */
export function effectiveWidth(width: number, combined: number): number {
  const scale = combined > 0 ? combined : 1;
  return width / Math.min(scale, WIDTH_SCALE_CAP);
}

/** A stored value, or the default for anything unknown. */
export function parseTextSize(raw: string | null): TextSize {
  return TEXT_SIZE_ORDER.find((size) => size === raw) ?? 'default';
}

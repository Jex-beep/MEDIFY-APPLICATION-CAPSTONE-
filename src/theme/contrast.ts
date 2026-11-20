/** WCAG 2.1 AA minimum contrast ratios (NFR-01). */
export const WCAG_AA = {
  /** Body text, labels, anything under 18 pt (or 14 pt bold). SC 1.4.3. */
  text: 4.5,
  /** Large text: 18 pt and up, or 14 pt bold and up. SC 1.4.3. */
  largeText: 3,
  /** Edges and marks a person needs to see a control or its state. SC 1.4.11. */
  nonText: 3,
} as const;

const HEX = /^#?[0-9a-fA-F]{6}$/;

function channel(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** WCAG relative luminance of an opaque 6-digit hex colour (0 = black, 1 = white). */
export function relativeLuminance(hex: string): number {
  if (!HEX.test(hex)) {
    throw new Error(`Expected a 6-digit hex colour, got "${hex}"`);
  }
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.x contrast ratio between two opaque hex colours, from 1 to 21. */
export function contrastRatio(hexA: string, hexB: string): number {
  const a = relativeLuminance(hexA);
  const b = relativeLuminance(hexB);
  const [hi, lo] = a > b ? [a, b] : [b, a];
  return (hi + 0.05) / (lo + 0.05);
}

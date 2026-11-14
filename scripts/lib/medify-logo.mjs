// The Medify logo on its 36-unit grid, as in src/components/shell/MedifyLogo.tsx: a dark green
// rounded tile, a white dot, and a capsule (coral top, white bottom).
import { ACCENT, BRAND_DARK, inCapsule, inCircle, inRoundRect, WHITE } from './raster.mjs';

export const GRID = 36;
const TILE_RADIUS = 10;

// The dot (6) and capsule (10 x 18) stack with a 2 gap, centred in the tile: 26 tall from y 5.
const DOT = { cx: 18, cy: 8, r: 3 };
const CAPSULE = { left: 13, top: 13, width: 10, height: 18 };
/** The glyph's centre and height, used to scale it. */
const CENTRE = 18;
const GLYPH_HEIGHT = 26;

/** The dot and capsule only: their colour at a point, or null. `mono` paints both one colour. */
export function glyph(x, y, mono = null) {
  if (inCircle(x, y, DOT.cx, DOT.cy, DOT.r)) return mono ?? WHITE;
  const { left, top, width, height } = CAPSULE;
  if (!inCapsule(x, y, left, top, width, height)) return null;
  if (mono) return mono;
  return y < top + height / 2 ? ACCENT : WHITE;
}

/** The glyph scaled about the centre so it is `fraction` of the picture tall. */
export function scaledGlyph(fraction, mono = null) {
  const scale = (fraction * GRID) / GLYPH_HEIGHT;
  return (x, y) => glyph(CENTRE + (x - CENTRE) / scale, CENTRE + (y - CENTRE) / scale, mono);
}

/** The rounded tile with the glyph (the splash icon and the favicon). Transparent outside. */
export function tile(x, y) {
  if (!inRoundRect(x, y, 0, 0, GRID, GRID, TILE_RADIUS)) return null;
  return glyph(x, y) ?? BRAND_DARK;
}

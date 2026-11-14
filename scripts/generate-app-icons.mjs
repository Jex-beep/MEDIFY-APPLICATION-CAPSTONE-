// Draws the app icon, the Android adaptive icon layers and the web favicon from the Medify
// logo (it-9 D10) into assets/images/. Node only (built-in zlib), no dependencies:
//   node scripts/generate-app-icons.mjs
// The iOS icon (assets/expo.icon, Apple's Icon Composer format) is not generated (C72).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GRID, scaledGlyph, tile } from './lib/medify-logo.mjs';
import { BRAND_DARK, renderPng, WHITE } from './lib/raster.mjs';

const ICON_SIZE = 1024;
const FAVICON_SIZE = 196;
/** The glyph's height on the full-bleed icon. */
const ICON_GLYPH = 0.56;
/**
 * The glyph's height on the adaptive foreground. Every point of the glyph lies within half its
 * height of the centre, so 0.46 keeps it inside the 66% safe circle with room to spare.
 */
const ADAPTIVE_GLYPH = 0.46;

const iconGlyph = scaledGlyph(ICON_GLYPH);

const images = {
  // Opaque and full bleed: the stores and launchers apply their own mask.
  'icon.png': { size: ICON_SIZE, sample: (x, y) => iconGlyph(x, y) ?? BRAND_DARK },
  'android-icon-foreground.png': { size: ICON_SIZE, sample: scaledGlyph(ADAPTIVE_GLYPH) },
  'android-icon-background.png': { size: ICON_SIZE, sample: () => BRAND_DARK },
  // Android 13+ themed icons use only the alpha channel.
  'android-icon-monochrome.png': { size: ICON_SIZE, sample: scaledGlyph(ADAPTIVE_GLYPH, WHITE) },
  'favicon.png': { size: FAVICON_SIZE, sample: tile },
};

const dir = join(dirname(fileURLToPath(import.meta.url)), '..', 'assets', 'images');
for (const [name, { size, sample }] of Object.entries(images)) {
  const target = join(dir, name);
  writeFileSync(target, renderPng({ size, grid: GRID, sample }));
  process.stdout.write(`Wrote ${target}\n`);
}

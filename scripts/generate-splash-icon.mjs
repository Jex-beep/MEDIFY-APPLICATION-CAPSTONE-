// Draws the Medify logo tile for the native splash screen (it-8 D12) and writes
// assets/images/splash-icon.png. Node only (built-in zlib), no dependencies:
//   node scripts/generate-splash-icon.mjs
// The drawing code is shared with the app icons (scripts/lib, it-9 D10).
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { GRID, tile } from './lib/medify-logo.mjs';
import { renderPng } from './lib/raster.mjs';

const SIZE = 1024;

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const target = join(root, 'assets', 'images', 'splash-icon.png');
writeFileSync(target, renderPng({ size: SIZE, grid: GRID, sample: tile }));
process.stdout.write(`Wrote ${target}\n`);

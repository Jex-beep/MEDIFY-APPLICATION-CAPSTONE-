// A tiny shape rasteriser and PNG encoder for the generated brand images (it-8 D12, it-9 D10).
// Node only (built-in zlib), no dependencies. Shapes are tested in "grid units"; a picture of
// `size` pixels covers `grid` units, and every pixel averages SUPERSAMPLE x SUPERSAMPLE samples.
import { deflateSync } from 'node:zlib';

const DEFAULT_SUPERSAMPLE = 4;

export const BRAND_DARK = [0x16, 0x3f, 0x35];
export const ACCENT = [0xe8, 0x73, 0x5a];
export const WHITE = [0xff, 0xff, 0xff];

/** Inside a rounded rectangle. */
export function inRoundRect(x, y, left, top, width, height, radius) {
  if (x < left || y < top || x > left + width || y > top + height) return false;
  const cx = Math.min(Math.max(x, left + radius), left + width - radius);
  const cy = Math.min(Math.max(y, top + radius), top + height - radius);
  return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
}

/** Inside a circle. */
export function inCircle(x, y, cx, cy, r) {
  return (x - cx) ** 2 + (y - cy) ** 2 <= r ** 2;
}

/** Inside a vertical capsule (a rounded rectangle with fully round ends). */
export function inCapsule(x, y, left, top, width, height) {
  return inRoundRect(x, y, left, top, width, height, width / 2);
}

/** One pixel, averaged over the samples (colour averaged over covered samples, then alpha). */
function pixel(px, py, k, sample, supersample) {
  let r = 0;
  let g = 0;
  let b = 0;
  let covered = 0;
  for (let sy = 0; sy < supersample; sy += 1) {
    for (let sx = 0; sx < supersample; sx += 1) {
      const colour = sample((px + (sx + 0.5) / supersample) / k, (py + (sy + 0.5) / supersample) / k);
      if (!colour) continue;
      r += colour[0];
      g += colour[1];
      b += colour[2];
      covered += 1;
    }
  }
  if (covered === 0) return [0, 0, 0, 0];
  const alpha = Math.round((covered / supersample ** 2) * 255);
  return [Math.round(r / covered), Math.round(g / covered), Math.round(b / covered), alpha];
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buffer) {
  let c = 0xffffffff;
  for (const byte of buffer) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

/**
 * A square RGBA PNG of `size` pixels. `sample(x, y)` gets a point in grid units (0 to `grid`)
 * and returns an [r, g, b] colour, or null for transparent.
 */
export function renderPng({ size, grid, sample, supersample = DEFAULT_SUPERSAMPLE }) {
  const k = size / grid;
  const rows = [];
  for (let y = 0; y < size; y += 1) {
    const row = Buffer.alloc(1 + size * 4); // filter byte 0 (none), then RGBA
    for (let x = 0; x < size; x += 1) Buffer.from(pixel(x, y, k, sample, supersample)).copy(row, 1 + x * 4);
    rows.push(row);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 6, 0, 0, 0], 8); // 8-bit, RGBA, deflate, adaptive filtering, no interlace
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(Buffer.concat(rows), { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

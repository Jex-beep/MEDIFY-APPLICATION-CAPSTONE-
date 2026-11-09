/**
 * Splits long strings for storage that rejects large values (SecureStore, plan D11).
 * Pure. Splits by character, never inside a UTF-16 surrogate pair, and measures chunk size
 * in UTF-8 bytes so each stored value stays under the limit.
 */

function utf8Length(codePoint: number): number {
  if (codePoint < 0x80) return 1;
  if (codePoint < 0x800) return 2;
  if (codePoint < 0x10000) return 3;
  return 4;
}

/** Chunks of at most `maxBytes` UTF-8 bytes each. An empty string gives no chunks. */
export function splitIntoChunks(value: string, maxBytes: number): string[] {
  if (maxBytes < 4) throw new Error('Chunk size must be at least 4 bytes.');
  const chunks: string[] = [];
  let current = '';
  let currentBytes = 0;
  for (const char of value) {
    const bytes = utf8Length(char.codePointAt(0) ?? 0);
    if (currentBytes + bytes > maxBytes) {
      chunks.push(current);
      current = '';
      currentBytes = 0;
    }
    current += char;
    currentBytes += bytes;
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/** The original string, or null when any chunk is missing (a partial write). */
export function joinChunks(chunks: readonly (string | null | undefined)[]): string | null {
  if (chunks.some((c) => c === null || c === undefined)) return null;
  return chunks.join('');
}

/**
 * Atomic writes (review round 1): each value is written as a new generation of chunks,
 * `${key}.${generation}.${i}`, and only then does the pointer `${key}.n` = "generation:count"
 * switch to it. A write killed half-way leaves the pointer on the old, complete generation.
 */
export interface ChunkPointer {
  generation: string;
  count: number;
}

const GENERATION = /^[a-z0-9]{1,16}$/;

export function chunkKey(key: string, generation: string, index: number): string {
  return `${key}.${generation}.${index}`;
}

export function pointerKey(key: string): string {
  return `${key}.n`;
}

export function formatPointer({ generation, count }: ChunkPointer): string {
  return `${generation}:${count}`;
}

/** The pointer stored under `${key}.n`, or null when absent or malformed. */
export function parsePointer(raw: string | null): ChunkPointer | null {
  const match = raw === null ? null : /^([^:]+):(\d{1,4})$/.exec(raw);
  if (!match || !GENERATION.test(match[1])) return null;
  return { generation: match[1], count: Number(match[2]) };
}

/** A generation tag different from the current one. `seed` is any number (time, random). */
export function nextGeneration(current: string | null, seed: number): string {
  const candidate = Math.abs(Math.floor(seed)).toString(36).slice(-10) || '0';
  return candidate === current ? `${candidate}x` : candidate;
}

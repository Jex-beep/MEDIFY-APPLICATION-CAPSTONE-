import {
  chunkKey,
  formatPointer,
  joinChunks,
  nextGeneration,
  parsePointer,
  pointerKey,
  splitIntoChunks,
} from './chunking';

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

describe('SecureStore chunking (plan D11)', () => {
  it('gives no chunks for an empty string, and joins back to it', () => {
    expect(splitIntoChunks('', 1800)).toEqual([]);
    expect(joinChunks([])).toBe('');
  });

  it('keeps a value of exactly the chunk size in one chunk', () => {
    const value = 'a'.repeat(1800);
    expect(splitIntoChunks(value, 1800)).toEqual([value]);
    expect(splitIntoChunks(`${value}b`, 1800)).toHaveLength(2);
  });

  it('round-trips 5000 bytes with every chunk under the limit', () => {
    const value = Array.from({ length: 5000 }, (_, i) => String.fromCharCode(97 + (i % 26))).join('');
    const chunks = splitIntoChunks(value, 1800);
    expect(chunks).toHaveLength(3);
    expect(chunks.every((c) => utf8Bytes(c) <= 1800)).toBe(true);
    expect(joinChunks(chunks)).toBe(value);
  });

  it('splits by character and measures multibyte characters in UTF-8 bytes', () => {
    const value = `${'é'.repeat(500)}${'💊'.repeat(300)}ñ`;
    const chunks = splitIntoChunks(value, 100);
    expect(chunks.every((c) => utf8Bytes(c) <= 100)).toBe(true);
    expect(chunks.join('')).toBe(value);
    // No chunk starts with a lone low surrogate (a pill emoji split in half).
    expect(chunks.every((c) => !/^[\uDC00-\uDFFF]/.test(c))).toBe(true);
  });

  it('refuses a read when any chunk is missing', () => {
    expect(joinChunks(['a', null, 'c'])).toBeNull();
    expect(joinChunks(['a', undefined])).toBeNull();
  });

  it('rejects a chunk size that cannot hold one character', () => {
    expect(() => splitIntoChunks('x', 3)).toThrow();
  });

  it('names generation chunk keys and the pointer key', () => {
    expect(chunkKey('sb-auth', 'k3x9', 2)).toBe('sb-auth.k3x9.2');
    expect(pointerKey('sb-auth')).toBe('sb-auth.n');
  });

  it('round-trips a pointer and rejects malformed ones', () => {
    const pointer = { generation: 'k3x9', count: 3 };
    expect(parsePointer(formatPointer(pointer))).toEqual(pointer);
    expect(parsePointer(null)).toBeNull();
    expect(parsePointer('3')).toBeNull(); // the old count-only format
    expect(parsePointer('k3x9:')).toBeNull();
    expect(parsePointer('k3x9:-1')).toBeNull();
    expect(parsePointer('K3/X:2')).toBeNull();
    expect(parsePointer('a:b:2')).toBeNull();
    expect(parsePointer('k3x9:12345')).toBeNull();
  });

  it('always moves to a new generation', () => {
    const first = nextGeneration(null, 1_700_000_000_000);
    expect(parsePointer(formatPointer({ generation: first, count: 1 }))).not.toBeNull();
    const same = nextGeneration(first, 1_700_000_000_000);
    expect(same).not.toBe(first);
    expect(parsePointer(formatPointer({ generation: same, count: 1 }))).not.toBeNull();
    expect(nextGeneration(null, 0)).toBe('0');
  });
});

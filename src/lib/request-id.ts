const BYTES = 16;
const BYTE_VALUES = 256;

/** An RFC 4122 version 4 id built from `random` (values in [0, 1)). */
export function requestIdFrom(random: () => number): string {
  const bytes = Array.from({ length: BYTES }, () => Math.floor(random() * BYTE_VALUES) % BYTE_VALUES);
  const withVersion = bytes.map((b, i) => (i === 6 ? (b & 0x0f) | 0x40 : i === 8 ? (b & 0x3f) | 0x80 : b));
  const hex = withVersion.map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/**
 * A new id for one write request (it-9 D5). The server stores a record under this id, so
 * sending the same request again can never record twice. It is an idempotency key, not a
 * secret: where the platform has no crypto.randomUUID, uniqueness from `random` is enough.
 */
export function newRequestId(random: () => number = Math.random): string {
  const native = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  return typeof native?.randomUUID === 'function' ? native.randomUUID() : requestIdFrom(random);
}

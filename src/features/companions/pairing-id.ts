/** Supabase uuids and mock ids; anything else from the URL is never used. */
const PAIRING_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function isPairingId(value: unknown): value is string {
  return typeof value === 'string' && PAIRING_ID.test(value);
}

/**
 * Philippine mobile numbers (plan D11). Accounts are keyed by E.164 "+639XXXXXXXXX".
 * Accepts "0917 555 0134", "09175550134", "+63 917 555 0134" and "639175550134";
 * spaces, dashes, dots and brackets are ignored.
 */
const PH_MOBILE = /^(?:\+?63|0)(9\d{9})$/;

/** "+639175550134", or null when the input is not a Philippine mobile number. */
export function normalizePhMobile(input: string): string | null {
  const compact = input.replace(/[\s\-.()]/g, '');
  const match = PH_MOBILE.exec(compact);
  return match ? `+63${match[1]}` : null;
}

function localDigits(e164: string): string | null {
  const normalized = normalizePhMobile(e164);
  return normalized ? `0${normalized.slice(3)}` : null;
}

/** "0917 *** 0134" — for showing a number on screen without revealing it whole. */
export function maskPhone(e164: string): string {
  const local = localDigits(e164);
  return local ? `${local.slice(0, 4)} *** ${local.slice(7)}` : '';
}

/** "0917 555 0134". */
export function formatLocalPhone(e164: string): string {
  const local = localDigits(e164);
  return local ? `${local.slice(0, 4)} ${local.slice(4, 7)} ${local.slice(7)}` : '';
}

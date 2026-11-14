/**
 * The Android app download link for the landing page (it-8 D10). Shown only when
 * EXPO_PUBLIC_APK_URL is a valid https URL; anything else (unset, http:, javascript:) is null.
 */
export function apkUrl(raw: string | undefined = process.env.EXPO_PUBLIC_APK_URL): string | null {
  if (typeof raw !== 'string' || raw.trim() === '') return null;
  try {
    const url = new URL(raw.trim());
    return url.protocol === 'https:' && url.hostname !== '' ? url.toString() : null;
  } catch {
    return null;
  }
}

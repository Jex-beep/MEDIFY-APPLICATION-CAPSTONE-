import { devicePrefs, type DevicePrefKey, type DevicePrefPort } from '@/lib/device-prefs';

/** Whether this account has closed the voice help with "Got it" on this device (it-19 D5). */
export interface VoiceHelpPref {
  isHidden(): Promise<boolean>;
  hide(): Promise<void>;
}

const HIDDEN = '1';
/** Store keys allow letters, digits, ".", "-" and "_" (expo-secure-store). */
const UNSAFE_KEY_CHARS = /[^A-Za-z0-9_-]/g;

export function voiceHelpKey(accountId: string): DevicePrefKey {
  return `medify.voice.helpHidden.${accountId.replace(UNSAFE_KEY_CHARS, '_')}`;
}

/** A pref that is never hidden and never saves: used until the account is known. */
const NEVER_HIDDEN: VoiceHelpPref = {
  isHidden: async () => false,
  hide: async () => undefined,
};

/**
 * The voice help choice, kept per account on this device. Each account on a shared phone sees
 * the privacy text before its own first listen (entries 137 and 143). Nothing goes to the server.
 */
export function voiceHelpPref(accountId: string | null, port: DevicePrefPort = devicePrefs): VoiceHelpPref {
  if (!accountId) return NEVER_HIDDEN;
  const key = voiceHelpKey(accountId);
  return {
    isHidden: async () => (await port.read(key)) === HIDDEN,
    hide: () => port.write(key, HIDDEN),
  };
}

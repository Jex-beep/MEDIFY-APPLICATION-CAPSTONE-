import { Platform } from 'react-native';

import { VOICE_COPY } from '@/domain/voice-copy';

/** True on the Android (or iOS) app, false in the browser (it-18 D6). Read at call time. */
function isPhone(): boolean {
  return Platform.OS !== 'web';
}

/** What happens to the sound, shown before the first listen: the browser's or the phone's wording. */
export function voicePrivacyText(): string {
  return isPhone() ? VOICE_COPY.privacyPhone : VOICE_COPY.privacy;
}

/** The notice when the microphone is refused: where to allow it on this platform. */
export function voiceMicBlockedText(): string {
  return isPhone() ? VOICE_COPY.micBlockedPhone : VOICE_COPY.micBlocked;
}

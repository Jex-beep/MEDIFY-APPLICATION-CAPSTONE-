/**
 * Words for voice (it-12; FR-45, FR-46; mockup 184). Saying a medicine's name only opens its
 * confirmation prompt. Every message that says nothing was opened also says what to do next.
 */

function joinNames(names: readonly string[]): string {
  if (names.length <= 1) return names[0] ?? '';
  return `${names.slice(0, -1).join(', ')} or ${names[names.length - 1]}`;
}

export const VOICE_COPY = {
  /** The bar on Today (184). */
  start: 'Say a medicine',
  startLabel: 'Say the name of a medicine to open its dose',
  listening: 'Listening…',
  listeningHint: 'Say the name of the medicine you took.',
  stop: 'Stop',
  /** In the prompt that voice opened (184). */
  promptNote: 'Nothing is recorded until you confirm on screen.',
  promptConfirm: 'Yes, I took it',
  promptCancel: 'Cancel',
  /** Shown on the first press, before any listening: the next press starts it. */
  privacyThenPress: 'Press the microphone again to start listening.',
  /** Closes the voice help for good on this device (it-19 D5). */
  gotIt: 'Got it',
  /** The "i" button that opens the voice help again. */
  aboutVoice: 'About voice',
  privacy:
    'Your browser turns what you say into text, and may send the sound to its own speech service to do that. Medify gets only the text and does not keep it.',
  /** The same line on the Android app (it-18 D6). */
  privacyPhone:
    'Your phone turns what you say into text. If it has an English speech model, this happens on the phone; if not, its speech service (usually Google’s) may receive the sound to do it. Medify gets only the text and does not keep it.',
  notHeard: 'Medify did not hear the name of one of today’s medicines. Try again, or tap the dose.',
  noSpeech: 'Medify did not hear anything. Try again, or tap the dose.',
  micBlocked:
    'Medify cannot use the microphone. Allow it in your browser’s settings for this page, or tap the dose instead.',
  /** The same notice on the Android app (it-18 D6). */
  micBlockedPhone:
    'Medify cannot use the microphone. Allow it for Medify in your phone’s Settings, under Apps, or tap the dose instead.',
  unavailable: 'Speech recognition cannot be used right now. Try again later, or tap the dose.',
  failed: 'Listening stopped because of a problem. Try again, or tap the dose.',
  ambiguous: (names: readonly string[]): string => `That could be ${joinNames(names)}. Tap the one you mean.`,
  severalOpen: (name: string): string =>
    `More than one dose of ${name} can be confirmed now. Tap the one you mean.`,
  nothingOpen: (name: string): string => `No dose of ${name} can be confirmed right now. Its card shows why.`,
} as const;

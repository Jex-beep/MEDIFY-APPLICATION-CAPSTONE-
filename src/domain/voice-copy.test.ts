import { VOICE_COPY } from './voice-copy';

describe('voice copy (it-12)', () => {
  it('names the voice help buttons (it-19 D5)', () => {
    expect(VOICE_COPY.gotIt).toBe('Got it');
    expect(VOICE_COPY.aboutVoice).toBe('About voice');
    expect(VOICE_COPY.privacyThenPress).toBe('Press the microphone again to start listening.');
  });

  it('lists two or more names in plain words', () => {
    expect(VOICE_COPY.ambiguous(['Amlodipine', 'Metformin'])).toBe(
      'That could be Amlodipine or Metformin. Tap the one you mean.',
    );
    expect(VOICE_COPY.ambiguous(['A', 'B', 'C'])).toBe('That could be A, B or C. Tap the one you mean.');
    expect(VOICE_COPY.ambiguous(['Metformin'])).toBe('That could be Metformin. Tap the one you mean.');
  });

  it('every message that opened nothing says what to do next', () => {
    const messages = [
      VOICE_COPY.notHeard,
      VOICE_COPY.noSpeech,
      VOICE_COPY.micBlocked,
      VOICE_COPY.micBlockedPhone,
      VOICE_COPY.failed,
      VOICE_COPY.ambiguous(['A', 'B']),
      VOICE_COPY.severalOpen('Metformin'),
    ];
    for (const message of messages) expect(message).toMatch(/tap/i);
    expect(VOICE_COPY.nothingOpen('Metformin')).toContain('Its card shows why');
  });

  it('never says a dose was recorded, and says where recording happens', () => {
    const all = [
      ...Object.values(VOICE_COPY).filter((value) => typeof value === 'string'),
      VOICE_COPY.ambiguous(['A', 'B']),
      VOICE_COPY.severalOpen('Metformin'),
      VOICE_COPY.nothingOpen('Metformin'),
    ].join(' ');
    expect(all).not.toMatch(/recorded as taken|has been recorded|saved/i);
    expect(VOICE_COPY.promptNote).toBe('Nothing is recorded until you confirm on screen.');
  });
});

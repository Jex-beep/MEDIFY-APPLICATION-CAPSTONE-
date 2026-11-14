import { allLandingText, copyright, FEATURES } from './landing-copy';

describe('landing copy (it-8 D10, C61)', () => {
  const text = allLandingText();

  it.each([/SMS/i, /google play/i, /app store/i, /never miss/i, /compliant/i, /reminder/i])(
    'makes no claim matching %s',
    (pattern) => {
      text.forEach((line) => expect(line).not.toMatch(pattern));
    },
  );

  it('mentions text messages only to say they are not available yet', () => {
    const mentions = text.filter((line) => /text.message/i.test(line));
    expect(mentions).toHaveLength(1);
    expect(mentions[0]).toContain('Text-message alerts are not available yet.');
  });

  it('has six features and a copyright from the clock year', () => {
    expect(FEATURES).toHaveLength(6);
    expect(copyright(2026)).toBe('© 2026 Medify.');
  });
});

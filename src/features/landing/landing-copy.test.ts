import { allLandingText, copyright, FEATURES } from './landing-copy';

describe('landing copy (it-8 D10, C61)', () => {
  const text = allLandingText();

  it.each([/SMS/i, /google play/i, /app store/i, /never miss/i, /compliant/i, /reminder/i])(
    'makes no claim matching %s',
    (pattern) => {
      text.forEach((line) => expect(line).not.toMatch(pattern));
    },
  );

  it('mentions text messages only as the second way a companion alert arrives (it-16 D7)', () => {
    const mentions = text.filter((line) => /text.message/i.test(line));
    expect(mentions).toEqual([
      "If a dose isn't confirmed in time, the companion you chose gets an alert in Medify and by text message that names the medicine.",
      "If it isn't confirmed in time, your companion gets an alert in Medify and by text message.",
    ]);
    text.forEach((line) => expect(line).not.toMatch(/not available yet/));
  });

  it('has six features and a copyright from the clock year', () => {
    expect(FEATURES).toHaveLength(6);
    expect(copyright(2026)).toBe('© 2026 Medify.');
  });
});

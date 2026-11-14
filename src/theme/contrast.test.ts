import { contrastRatio } from './contrast';
import { palette } from './tokens';

const c = palette.light;

const pairs: [string, string, string][] = [
  ['text on background', c.text, c.background],
  ['text on surface', c.text, c.surface],
  ['toTakeStrong on toTakeSoft', c.toTakeStrong, c.toTakeSoft],
  ['text on toTakeSoft', c.text, c.toTakeSoft],
  ['takenStrong on takenSoft', c.takenStrong, c.takenSoft],
  ['alertStrong on alertSoft', c.alertStrong, c.alertSoft],
  ['lateStrong on lateSoft', c.lateStrong, c.lateSoft],
  ['infoStrong on infoSoft', c.infoStrong, c.infoSoft],
  ['onPrimary on primary', c.onPrimary, c.primary],
  ['textMuted on surface', c.textMuted, c.surface],
  ['textMuted on background', c.textMuted, c.background],
  ['textMuted on surfaceMuted', c.textMuted, c.surfaceMuted],
  ['textMuted on alertSoft', c.textMuted, c.alertSoft],
  ['skippedStrong on surfaceMuted', c.skippedStrong, c.surfaceMuted],
  ['primary on surface', c.primary, c.surface],
  ['primary on headerBg', c.primary, c.headerBg],
  ['takenStrong on background', c.takenStrong, c.background],
  ['onPrimary on primaryPressed', c.onPrimary, c.primaryPressed],
  ['alertStrong on surface', c.alertStrong, c.surface],
  // it-8 landing page and onboarding
  ['toTakeStrong on background (hero accent phrase)', c.toTakeStrong, c.background],
  ['brandDark on background (headings)', c.brandDark, c.background],
  ['text on accent (problem band)', c.text, c.accent],
  ['onPrimary on brandDark (get the app panel)', c.onPrimary, c.brandDark],
  ['toTakeStrong on surface (problem numbers)', c.toTakeStrong, c.surface],
  ['primary on background (About Medify link)', c.primary, c.background],
  ['textMuted on surfaceMuted (footer)', c.textMuted, c.surfaceMuted],
  ['brandDark on surface (feature titles, slide titles)', c.brandDark, c.surface],
];

describe('palette contrast', () => {
  it.each(pairs)('%s is at least 4.5:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(4.5);
  });

  it('returns 21 for black on white', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });

  it('rejects malformed colours', () => {
    expect(() => contrastRatio('red', '#FFFFFF')).toThrow();
  });
});

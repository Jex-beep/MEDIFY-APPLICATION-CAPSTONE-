import { contrastRatio, relativeLuminance, WCAG_AA } from './contrast';
import { palette } from './tokens';

const c = palette.light;

type Pair = [name: string, foreground: string, background: string];

/** Every text / background pair the app draws (NFR-01, WCAG 2.1 AA 1.4.3): at least 4.5:1. */
const textPairs: Pair[] = [
  // Body and muted text on the page, cards, the header and muted panels
  ['text on background', c.text, c.background],
  ['text on surface', c.text, c.surface],
  ['text on headerBg (header, tabs)', c.text, c.headerBg],
  ['text on surfaceMuted (neutral notice, pressed rows)', c.text, c.surfaceMuted],
  ['textMuted on surface', c.textMuted, c.surface],
  ['textMuted on background', c.textMuted, c.background],
  ['textMuted on headerBg (account link, inactive tabs)', c.textMuted, c.headerBg],
  ['textMuted on surfaceMuted (neutral chip, footer)', c.textMuted, c.surfaceMuted],
  ['textMuted on alertSoft', c.textMuted, c.alertSoft],
  ['textMuted on lateSoft', c.textMuted, c.lateSoft],
  ['textMuted on takenSoft', c.textMuted, c.takenSoft],
  ['textMuted on infoSoft', c.textMuted, c.infoSoft],
  ['brandDark on background (headings)', c.brandDark, c.background],
  ['brandDark on surface (feature and slide titles)', c.brandDark, c.surface],
  // Primary on cream: links and ghost buttons
  ['primary on surface', c.primary, c.surface],
  ['primary on background (links)', c.primary, c.background],
  ['primary on headerBg', c.primary, c.headerBg],
  ['primary on surfaceMuted (ghost button pressed, segment)', c.primary, c.surfaceMuted],
  ['primary on border (segment pressed)', c.primary, c.border],
  // White on primary: primary button, selected segment, count badge
  ['onPrimary on primary', c.onPrimary, c.primary],
  ['onPrimary on primaryPressed', c.onPrimary, c.primaryPressed],
  ['onPrimary on brandDark (get the app panel)', c.onPrimary, c.brandDark],
  ['onPrimary on alertStrong (danger button)', c.onPrimary, c.alertStrong],
  // Danger outline button
  ['alertStrong on surface (danger outline, field errors)', c.alertStrong, c.surface],
  ['alertStrong on background (errors on the page)', c.alertStrong, c.background],
  ['alertStrong on alertSoft (danger outline pressed, alert chip and notice)', c.alertStrong, c.alertSoft],
  // Dose state tones: to take, taken, late, alert, info, skipped (chips, notice boxes, banners)
  ['toTakeStrong on toTakeSoft (to take chip)', c.toTakeStrong, c.toTakeSoft],
  ['text on toTakeSoft', c.text, c.toTakeSoft],
  ['toTakeStrong on background (hero accent phrase)', c.toTakeStrong, c.background],
  ['toTakeStrong on surface (problem numbers)', c.toTakeStrong, c.surface],
  ['takenStrong on takenSoft (taken chip, banner, notice)', c.takenStrong, c.takenSoft],
  ['takenStrong on surface', c.takenStrong, c.surface],
  ['takenStrong on background', c.takenStrong, c.background],
  ['lateStrong on lateSoft (late chip, offline banner, notice)', c.lateStrong, c.lateSoft],
  ['lateStrong on surface', c.lateStrong, c.surface],
  ['lateStrong on background', c.lateStrong, c.background],
  ['infoStrong on infoSoft (info notice)', c.infoStrong, c.infoSoft],
  ['infoStrong on surface', c.infoStrong, c.surface],
  ['skippedStrong on surfaceMuted (skipped)', c.skippedStrong, c.surfaceMuted],
  ['skippedStrong on surface', c.skippedStrong, c.surface],
  ['text on accent (problem band)', c.text, c.accent],
  // Disabled buttons: muted label on a muted surface, or on the card for ghost buttons (it-13)
  ['disabled: textMuted on surfaceMuted', c.textMuted, c.surfaceMuted],
  ['disabled ghost: textMuted on surface', c.textMuted, c.surface],
  ['disabled ghost: textMuted on background', c.textMuted, c.background],
];

/** Large text (counters, the title and display sizes): at least 3:1. All of it also passes 4.5:1. */
const largeTextPairs: Pair[] = [
  ['counter: toTakeStrong on toTakeSoft', c.toTakeStrong, c.toTakeSoft],
  ['counter: takenStrong on takenSoft', c.takenStrong, c.takenSoft],
  ['counter: alertStrong on alertSoft', c.alertStrong, c.alertSoft],
  ['title: brandDark on background', c.brandDark, c.background],
];

/** Edges and marks that show a control or its state (1.4.11): at least 3:1 against what is next to them. */
const nonTextPairs: Pair[] = [
  ['text field edge on surface', c.controlBorder, c.surface],
  ['text field edge on background', c.controlBorder, c.background],
  ['text field edge on headerBg', c.controlBorder, c.headerBg],
  ['field error edge on surface', c.alertBorder, c.surface],
  ['field error edge on background', c.alertBorder, c.background],
  ['focus ring on surface', c.focusRing, c.surface],
  ['focus ring on background', c.focusRing, c.background],
  ['focus ring on headerBg', c.focusRing, c.headerBg],
  ['unchecked checkbox, radio and switch edge on surface', c.textMuted, c.surface],
  ['checked checkbox, radio, switch on surface', c.primary, c.surface],
  ['switch thumb on its track (on)', c.surface, c.primary],
  ['primary button on background', c.primary, c.background],
  ['danger button on surface', c.alertStrong, c.surface],
  ['selected segment on its track', c.primary, c.surfaceMuted],
];

describe('palette contrast (WCAG 2.1 AA)', () => {
  it.each(textPairs)('%s is at least 4.5:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(WCAG_AA.text);
  });

  it.each(largeTextPairs)('%s (large text) is at least 3:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(WCAG_AA.largeText);
  });

  it.each(nonTextPairs)('%s is at least 3:1', (_name, fg, bg) => {
    expect(contrastRatio(fg, bg)).toBeGreaterThanOrEqual(WCAG_AA.nonText);
  });

  it('the decoration-only border would not pass as a field edge (why controlBorder exists)', () => {
    expect(contrastRatio(c.border, c.surface)).toBeLessThan(WCAG_AA.nonText);
  });
});

describe('contrastRatio (WCAG formula)', () => {
  it('returns 21 for black on white, 1 for a colour on itself, in either order', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#1E5B4A', '#1E5B4A')).toBe(1);
  });

  it('matches known values', () => {
    // #767676 on white is the classic smallest grey that passes 4.5:1.
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2);
    expect(relativeLuminance('#FFFFFF')).toBeCloseTo(1, 5);
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('808080')).toBeCloseTo(0.2159, 4);
  });

  it('rejects malformed colours', () => {
    expect(() => contrastRatio('red', '#FFFFFF')).toThrow();
    expect(() => contrastRatio('#FFF', '#FFFFFF')).toThrow();
    expect(() => relativeLuminance('rgba(0,0,0,0.5)')).toThrow();
  });
});

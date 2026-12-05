import { typography, type TypographyVariant } from './tokens';
import {
  capFor,
  combinedScale,
  effectiveWidth,
  iconSize,
  ICON_CAP,
  maxMultiplier,
  parseTextSize,
  scaledType,
  TEXT_SIZE_CAPS,
  TEXT_SIZE_ORDER,
  TEXT_SIZES,
} from './text-scale';

const VARIANTS = Object.keys(typography) as TypographyVariant[];
const SYSTEM_SCALES = [0.85, 1, 1.3, 2];

describe('text size steps (F10, D8)', () => {
  it('has four steps, small to extra large, and small keeps body text at 14.4 or more', () => {
    expect(TEXT_SIZE_ORDER).toEqual(['small', 'default', 'large', 'extraLarge']);
    expect(TEXT_SIZES).toEqual({ small: 0.9, default: 1, large: 1.15, extraLarge: 1.3 });
    expect(scaledType('body', 'small').fontSize).toBeGreaterThanOrEqual(14.4);
  });

  it('caps body 2.0, headings 1.6 and tab labels 1.2', () => {
    expect(TEXT_SIZE_CAPS.body).toBe(2);
    expect(TEXT_SIZE_CAPS.bodyStrong).toBe(2);
    expect(TEXT_SIZE_CAPS.label).toBe(2);
    expect(TEXT_SIZE_CAPS.heading).toBe(1.6);
    expect(TEXT_SIZE_CAPS.title).toBe(1.6);
    expect(TEXT_SIZE_CAPS.display).toBe(1.6);
    expect(TEXT_SIZE_CAPS.counter).toBe(1.6);
    expect(TEXT_SIZE_CAPS.tabLabel).toBe(1.2);
  });
});

describe('scaledType', () => {
  it('multiplies both the size and the line height, and keeps the font', () => {
    const large = scaledType('body', 'large');
    expect(large.fontSize).toBeCloseTo(16 * 1.15);
    expect(large.lineHeight).toBeCloseTo(24 * 1.15);
    expect(large.fontFamily).toBe(typography.body.fontFamily);
  });

  it('is the token itself at the default size', () => {
    for (const v of VARIANTS) expect(scaledType(v, 'default')).toEqual(typography[v]);
  });

  it('never scales a variant past its cap on its own (tab labels at extra large)', () => {
    expect(scaledType('tabLabel', 'extraLarge').fontSize).toBeCloseTo(14 * 1.2);
  });
});

describe('maxMultiplier', () => {
  it('is the cap divided by the app scale', () => {
    expect(maxMultiplier('body', 'extraLarge')).toBeCloseTo(2 / 1.3);
    expect(maxMultiplier('heading', 'small')).toBeCloseTo(1.6 / 0.9);
  });

  it('is never below 1', () => {
    for (const v of VARIANTS) {
      for (const s of TEXT_SIZE_ORDER) expect(maxMultiplier(v, s)).toBeGreaterThanOrEqual(1);
    }
  });

  it('keeps app × system under each cap, for every variant, step and system scale', () => {
    for (const v of VARIANTS) {
      for (const s of TEXT_SIZE_ORDER) {
        for (const system of SYSTEM_SCALES) {
          expect(combinedScale(v, s, system)).toBeLessThanOrEqual(TEXT_SIZE_CAPS[v] + 1e-9);
        }
      }
    }
  });

  it('still follows a small system font', () => {
    expect(combinedScale('body', 'default', 0.85)).toBeCloseTo(0.85);
  });
});

describe('a lower cap for one piece of text (it-19 review)', () => {
  it('keeps app × system under the lower cap, never below the default size', () => {
    for (const s of TEXT_SIZE_ORDER) {
      for (const system of SYSTEM_SCALES) {
        expect(combinedScale('label', s, system, 1.15)).toBeLessThanOrEqual(1.15 + 1e-9);
        expect(combinedScale('tabLabel', s, system, 1)).toBeLessThanOrEqual(1);
      }
    }
    expect(scaledType('tabLabel', 'extraLarge', 1).fontSize).toBe(14);
    expect(maxMultiplier('tabLabel', 'extraLarge', 1)).toBe(1);
    expect(scaledType('label', 'extraLarge', 1.15).fontSize).toBeCloseTo(16 * 1.15);
  });

  it('ignores a cap above the variant cap or below 1', () => {
    expect(capFor('tabLabel', 3)).toBe(1.2);
    expect(capFor('body', 0.5)).toBe(1);
    expect(capFor('body')).toBe(2);
  });
});

describe('iconSize', () => {
  it('follows the app and system scale', () => {
    expect(iconSize(20, 1, 1)).toBe(20);
    expect(iconSize(20, 1.15, 1)).toBe(23);
    expect(iconSize(20, 0.9, 1)).toBe(18);
  });

  it('is capped at 1.6 times the base', () => {
    expect(ICON_CAP).toBe(1.6);
    expect(iconSize(20, 1.3, 2)).toBe(32);
  });
});

describe('effectiveWidth', () => {
  it('divides the width by the combined scale, at most by 2', () => {
    expect(effectiveWidth(400, 1)).toBe(400);
    expect(effectiveWidth(390, 1.3)).toBeCloseTo(300);
    expect(effectiveWidth(400, 3)).toBe(200);
  });

  it('treats a scale of zero or less as 1', () => {
    expect(effectiveWidth(400, 0)).toBe(400);
  });
});

describe('parseTextSize', () => {
  it('reads a stored step', () => {
    expect(parseTextSize('extraLarge')).toBe('extraLarge');
    expect(parseTextSize('small')).toBe('small');
  });

  it('falls back to the default for anything else', () => {
    expect(parseTextSize(null)).toBe('default');
    expect(parseTextSize('huge')).toBe('default');
    expect(parseTextSize('')).toBe('default');
    expect(parseTextSize('toString')).toBe('default');
  });
});

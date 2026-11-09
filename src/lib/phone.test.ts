import { formatLocalPhone, maskPhone, normalizePhMobile } from './phone';

/**
 * The shared normalisation table. supabase/tests/companions_verification_1.sql (V1) checks the
 * identical cases against normalize_ph_mobile(), so the app and the database agree on which
 * number an invitation names. Change both together.
 */
export const PH_MOBILE_CASES: readonly (readonly [string, string | null])[] = [
  ['0917 555 0134', '+639175550134'],
  ['09175550134', '+639175550134'],
  ['+63 917 555 0134', '+639175550134'],
  ['639175550134', '+639175550134'],
  ['0917-555-0134', '+639175550134'],
  ['(0917) 555.0134', '+639175550134'],
  ['0817 555 0134', null],
  ['0917555013', null],
  ['0917 555 013a', null],
  ['+1 917 555 0134', null],
  ['', null],
  ['091755501345', null],
];

describe('Philippine mobile numbers (plan D11, it-4 D1)', () => {
  it.each(PH_MOBILE_CASES)('normalises %j to %j', (input, expected) => {
    expect(normalizePhMobile(input)).toBe(expected);
  });

  it('masks and formats a number', () => {
    expect(maskPhone('+639170004567')).toBe('0917 *** 4567');
    expect(formatLocalPhone('+639175554567')).toBe('0917 555 4567');
    expect(formatLocalPhone('639175554567')).toBe('0917 555 4567');
    expect(maskPhone('nonsense')).toBe('');
    expect(formatLocalPhone('nonsense')).toBe('');
  });
});

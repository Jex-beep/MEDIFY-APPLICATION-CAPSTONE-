import { formatLocalPhone, maskPhone, normalizePhMobile } from './phone';

describe('Philippine mobile numbers (plan D11)', () => {
  it.each(['0917 555 0134', '09175550134', '+63 917 555 0134', '639175550134', '0917-555-0134', '(0917) 555.0134'])(
    'accepts %s',
    (input) => {
      expect(normalizePhMobile(input)).toBe('+639175550134');
    },
  );

  it.each(['0817 555 0134', '0917555013', '0917 555 013a', '+1 917 555 0134', '', '091755501345'])(
    'rejects %s',
    (input) => {
      expect(normalizePhMobile(input)).toBeNull();
    },
  );

  it('masks and formats a number', () => {
    expect(maskPhone('+639170004567')).toBe('0917 *** 4567');
    expect(formatLocalPhone('+639175554567')).toBe('0917 555 4567');
    expect(formatLocalPhone('639175554567')).toBe('0917 555 4567');
    expect(maskPhone('nonsense')).toBe('');
    expect(formatLocalPhone('nonsense')).toBe('');
  });
});

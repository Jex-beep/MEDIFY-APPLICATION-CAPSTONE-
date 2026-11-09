import { INVITE_PHONE_EMPTY, INVITE_PHONE_INVALID, validateInvitePhone } from './companion-validation';

describe('validateInvitePhone', () => {
  it('asks for a number when the field is empty', () => {
    expect(validateInvitePhone('   ')).toEqual({ error: INVITE_PHONE_EMPTY });
  });

  it('rejects numbers that are not Philippine mobiles', () => {
    expect(validateInvitePhone('0917 555')).toEqual({ error: INVITE_PHONE_INVALID });
    expect(validateInvitePhone('+1 917 555 0134')).toEqual({ error: INVITE_PHONE_INVALID });
  });

  it.each(['0917 000 0011', '09170000011', '+63 917 000 0011', '639170000011'])(
    'normalises %s to E.164',
    (input) => {
      expect(validateInvitePhone(input)).toEqual({ phone: '+639170000011' });
    },
  );
});

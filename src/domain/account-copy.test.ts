import {
  ACCOUNT_COPY,
  deactivatedStatusText,
  DEACTIVATED_PURGE_SENTENCE,
  DELETION_DAYS,
  deletionStatusText,
  formatDueDate,
  numberChangedText,
  REAUTH_WINDOW_MINUTES,
  signedOutNoticeCopy,
} from './account-copy';

describe('account copy (it-7 D5)', () => {
  it('names the purge date on the deactivated card when known (it-16 D9)', () => {
    expect(deactivatedStatusText('2027-12-14')).toBe(
      "Your account is deactivated, so reminders and your companion's alerts are off. It will be permanently deleted after 14 December 2027 unless you reactivate it.",
    );
    expect(deactivatedStatusText(null)).toBe(ACCOUNT_COPY.statusDeactivated);
    expect(deactivatedStatusText(undefined)).toBe(ACCOUNT_COPY.statusDeactivated);
    expect(deactivatedStatusText('2027-13-01')).toBe(ACCOUNT_COPY.statusDeactivated);
  });

  it('formats the due date like 15 Dec 2026', () => {
    expect(formatDueDate(new Date(2026, 11, 15, 9, 30))).toBe('15 Dec 2026');
    expect(deletionStatusText(new Date(2026, 11, 15))).toBe('Your account is set to be deleted on 15 Dec 2026.');
    expect(deletionStatusText(null)).toBe('Your account is set to be deleted soon.');
  });

  it('gives both sign-in notices', () => {
    expect(signedOutNoticeCopy({ kind: 'deactivated' })).toEqual({
      title: 'Your account is deactivated.',
      body: "Reminders and your companion's alerts are off. Sign in at any time to reactivate it.",
    });
    expect(signedOutNoticeCopy({ kind: 'deletionRequested', dueAt: new Date(2026, 11, 15) })).toEqual({
      title: 'Your account will be deleted on 15 Dec 2026.',
      body: 'Sign in before then to cancel the deletion.',
    });
    expect(signedOutNoticeCopy({ kind: 'deletionRequested', dueAt: null }).title).toBe(
      'Your account will be deleted soon.',
    );
  });

  it('states the one-year rule on the deactivate card and dialog (it-12 D9)', () => {
    const sentence =
      'If you stay deactivated for one year, your account and records are permanently deleted. Medify texts you 30 days before that happens.';
    expect(DEACTIVATED_PURGE_SENTENCE).toBe(sentence);
    expect(ACCOUNT_COPY.deactivateBody.endsWith(` ${sentence}`)).toBe(true);
    expect(ACCOUNT_COPY.deactivateDialogBody.endsWith(` ${sentence}`)).toBe(true);
    // The reactivation banner is unchanged.
    expect(ACCOUNT_COPY.statusDeactivated).not.toMatch(/one year/i);
    expect(ACCOUNT_COPY.phoneHint).not.toMatch(/SMS/);
  });

  it('mirrors the server constants', () => {
    expect(DELETION_DAYS).toBe(30);
    expect(REAUTH_WINDOW_MINUTES).toBe(5);
    expect(ACCOUNT_COPY.deleteBody).toContain('30 days');
  });
});

describe('changing the number (it-9 D9)', () => {
  it('says what the change does, and what it does to companion requests', () => {
    expect(ACCOUNT_COPY.phoneHint).toBe('You sign in with this number.');
    expect(ACCOUNT_COPY.changeNumber).toBe('Change number');
    expect(ACCOUNT_COPY.changeNumberTitle).toBe('Change your mobile number');
    expect(ACCOUNT_COPY.changeNumberNotice).toBe(
      'Medify will text a code to the new number to check it is yours. Companion requests sent to your old number will no longer reach you.',
    );
    expect(ACCOUNT_COPY.newPhoneHint).toBe('A Philippine mobile number, like 0917 555 0134.');
    expect(ACCOUNT_COPY.checkPhoneTitle).toBe('Check your new phone');
  });

  it('confirms the new number in the local format', () => {
    expect(numberChangedText('+639170000020')).toBe(
      'Your mobile number is now 0917 000 0020. Use it the next time you sign in.',
    );
  });
});

import {
  ACCOUNT_COPY,
  DELETION_DAYS,
  deletionStatusText,
  formatDueDate,
  REAUTH_WINDOW_MINUTES,
  signedOutNoticeCopy,
} from './account-copy';

describe('account copy (it-7 D5)', () => {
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

  it('never promises the one-year purge that is not built (C44)', () => {
    const texts = [ACCOUNT_COPY.deactivateBody, ACCOUNT_COPY.deactivateDialogBody, ACCOUNT_COPY.statusDeactivated];
    for (const text of texts) expect(text).not.toMatch(/one year/i);
    expect(ACCOUNT_COPY.phoneHint).not.toMatch(/SMS/);
  });

  it('mirrors the server constants', () => {
    expect(DELETION_DAYS).toBe(30);
    expect(REAUTH_WINDOW_MINUTES).toBe(5);
    expect(ACCOUNT_COPY.deleteBody).toContain('30 days');
  });
});

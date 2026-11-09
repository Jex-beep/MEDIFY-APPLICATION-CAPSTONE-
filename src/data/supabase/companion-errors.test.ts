import { COMPANION_MESSAGES, companionErrorFrom } from './companion-errors';
import type { DbError } from './gateway';

const db = (code: string): DbError => ({ kind: 'db', code, message: code });

describe('companionErrorFrom (it-4 D17)', () => {
  it.each([
    ['MDP02', 'INVALID_PHONE', 'Enter a Philippine mobile number, like 0917 555 0134.'],
    ['MDP04', 'OWN_NUMBER', "That's your own number. Ask someone else to be your companion."],
    ['MDP03', 'RATE_LIMITED', "You've sent several requests today. Try again tomorrow."],
    ['MDP01', 'NOT_FOUND', 'This request or arrangement has changed. Please refresh and try again.'],
    ['MDV01', 'NOT_FOUND', COMPANION_MESSAGES.notFound],
    ['MDA02', 'ACCOUNT_INACTIVE', "Reactivate your account first. Companion arrangements are paused while it isn't active."],
  ])('%s becomes %s', (code, want, message) => {
    expect(companionErrorFrom(db(code), 'write')).toEqual({ code: want, message });
  });

  it('names the current companion for MDP05, with a fallback', () => {
    expect(companionErrorFrom(db('MDP05'), 'write', 'Miguel').message).toBe('Miguel is already your companion.');
    expect(companionErrorFrom(db('MDP05'), 'write').message).toBe('This person is already your companion.');
  });

  it('distinguishes network writes from reads, and handles sign-out', () => {
    expect(companionErrorFrom({ kind: 'network' }, 'write').message).toBe(
      "We could not reach Medify, so we can't tell whether this went through. Check your connection, then look at Companions again.",
    );
    expect(companionErrorFrom({ kind: 'network' }, 'read').message).toBe(
      'We could not reach Medify. Check your internet connection and try again.',
    );
    expect(companionErrorFrom({ kind: 'auth' }, 'read')).toEqual({
      code: 'SIGNED_OUT',
      message: 'You have been signed out. Please sign in again.',
    });
  });

  it('never shows a SQLSTATE', () => {
    expect(companionErrorFrom(db('23505'), 'write').message).not.toMatch(/23505|MD/);
    expect(COMPANION_MESSAGES.doneNotRefreshed).toBe('Done, but Companions could not refresh. Pull down or reopen this screen.');
  });
});

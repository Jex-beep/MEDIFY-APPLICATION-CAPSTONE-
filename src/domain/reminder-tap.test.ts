import { doseId, OTHER_OWNER, OWNER } from './reminder-test-helpers';
import { parseReminderData, tapDecision, type TapAuth } from './reminder-tap';
import { REMINDER_KIND } from './reminders';

const DATA = { kind: REMINDER_KIND, doseId: doseId(1), ownerId: OWNER, fireAt: 1, sig: 's' };
const SIGNED_IN: TapAuth = { status: 'signedIn', profileId: OWNER, isAdmin: false, needsWelcome: false };
const tap = (data: unknown = DATA, isDefaultAction = true) => ({ data, isDefaultAction });

describe('parseReminderData (it-10 D9)', () => {
  it('reads a due-dose payload', () => {
    expect(parseReminderData(DATA)).toEqual({ doseId: doseId(1), ownerId: OWNER });
  });

  it.each([
    null,
    'text',
    [],
    {},
    { ...DATA, kind: 'other' },
    { ...DATA, doseId: 'not-a-uuid' },
    { ...DATA, doseId: 7 },
    { ...DATA, ownerId: '' },
    { ...DATA, ownerId: `${OWNER}/../x` },
  ])('rejects %p', (data) => {
    expect(parseReminderData(data)).toBeNull();
  });
});

describe('tapDecision (it-10 D9, FR-28)', () => {
  it('opens the dose for its own signed-in account', () => {
    expect(tapDecision(tap(), SIGNED_IN)).toEqual({ kind: 'open', doseId: doseId(1), ownerId: OWNER });
  });

  it('waits while the session is still loading', () => {
    expect(tapDecision(tap(), { ...SIGNED_IN, status: 'loading', profileId: null })).toEqual({ kind: 'wait' });
  });

  it('never opens another account’s dose', () => {
    expect(tapDecision(tap(), { ...SIGNED_IN, profileId: OTHER_OWNER })).toEqual({ kind: 'ignore' });
  });

  it('drops the tap when signed out, unavailable, an administrator or on the welcome screen', () => {
    expect(tapDecision(tap(), { ...SIGNED_IN, status: 'signedOut', profileId: null })).toEqual({ kind: 'ignore' });
    expect(tapDecision(tap(), { ...SIGNED_IN, status: 'unavailable', profileId: null })).toEqual({ kind: 'ignore' });
    expect(tapDecision(tap(), { ...SIGNED_IN, profileId: null })).toEqual({ kind: 'ignore' });
    expect(tapDecision(tap(), { ...SIGNED_IN, isAdmin: true })).toEqual({ kind: 'ignore' });
    expect(tapDecision(tap(), { ...SIGNED_IN, needsWelcome: true })).toEqual({ kind: 'ignore' });
  });

  it('ignores anything that is not a plain tap on a Medify reminder', () => {
    expect(tapDecision(tap(DATA, false), SIGNED_IN)).toEqual({ kind: 'ignore' });
    expect(tapDecision(tap({ url: '/account/delete' }), SIGNED_IN)).toEqual({ kind: 'ignore' });
    // A malformed payload is dropped even while loading: there is nothing to wait for.
    expect(tapDecision(tap(null), { ...SIGNED_IN, status: 'loading' })).toEqual({ kind: 'ignore' });
  });
});

import { RPC_MESSAGES } from './rpc-errors';
import { SUPPLY_MESSAGES, supplyErrorFrom } from './supply-errors';

const db = (code: string) => ({ kind: 'db' as const, code, message: 'x' });

describe('supplyErrorFrom (it-5 D9)', () => {
  it.each([
    [db('MDO01'), 'count', 'NOT_FOUND', 'We could not find this medicine. Please refresh and try again.'],
    [db('MDV01'), 'count', 'VALIDATION', 'Enter a whole number from 0 to 9999.'],
    [db('MDV01'), 'threshold', 'VALIDATION', 'Choose when Medify should warn you.'],
    [{ kind: 'network' as const }, 'count', 'NETWORK', SUPPLY_MESSAGES.networkWrite],
    [{ kind: 'auth' as const }, 'threshold', 'SIGNED_OUT', RPC_MESSAGES.signedOut],
    [db('XX000'), 'count', 'UNKNOWN', RPC_MESSAGES.unknown],
  ] as const)('%o (%s) → %s', (error, write, code, message) => {
    expect(supplyErrorFrom(error, write)).toEqual({ code, message });
  });

  it('the network write message says a second save is harmless; reads use the standard message', () => {
    expect(SUPPLY_MESSAGES.networkWrite).toMatch(/Saving the same number twice does no harm/);
    expect(SUPPLY_MESSAGES.networkRead).toBe('We could not reach Medify. Check your internet connection and try again.');
    expect(SUPPLY_MESSAGES.savedNotRefreshed).toBe(
      'Saved, but Supply could not refresh. Reopen this screen to see the new count.',
    );
  });
});

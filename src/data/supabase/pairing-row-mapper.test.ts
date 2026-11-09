import { overviewFrom, pairingFromRow } from './pairing-row-mapper';
import { iso, pairingRow } from './test-helpers';

describe('pairingFromRow (it-4 D13)', () => {
  it.each(['primary', 'companion', 'invitee'])('maps role %s', (role) => {
    expect(pairingFromRow(pairingRow({ role }))?.role).toBe(role);
  });

  it.each(['invited', 'active', 'paused', 'declined', 'expired'])('maps status %s', (status) => {
    expect(pairingFromRow(pairingRow({ status }))?.status).toBe(status);
  });

  it('keeps invited_phone only on the primary user own request', () => {
    const own = pairingFromRow(pairingRow({ role: 'primary', status: 'invited', counterpart_name: null, invited_phone: '+639170000011' }));
    expect(own?.invitedPhone).toBe('+639170000011');
    expect(own?.counterpartName).toBeNull();
    expect(pairingFromRow(pairingRow({ role: 'invitee', invited_phone: '+639170000011' }))?.invitedPhone).toBeNull();
    expect(pairingFromRow(pairingRow({ role: 'primary', invited_phone: 'not a number' }))?.invitedPhone).toBeNull();
  });

  it('maps an expired request and the dates', () => {
    const row = pairingFromRow(pairingRow({ role: 'primary', status: 'expired', invited_phone: '+639170000011', active_since: null }));
    expect(row?.status).toBe('expired');
    expect(row?.activeSince).toBeNull();
    expect(row?.invitedAt).toEqual(new Date(iso(9, 0, -30)));
  });

  it.each([
    ['a bad date', { responded_at: 'yesterday' }],
    ['a missing invited_at', { invited_at: null }],
    ['an unknown role', { role: 'owner' }],
    ['an unknown status', { status: 'revoked' }],
    ['a missing active flag', { is_counterpart_active: 'yes' }],
    ['a numeric name', { counterpart_name: 5 }],
  ])('returns null for %s', (_label, over) => {
    expect(pairingFromRow(pairingRow(over))).toBeNull();
  });

  it('returns null for something that is not a row', () => {
    expect(pairingFromRow(null)).toBeNull();
    expect(pairingFromRow([])).toBeNull();
  });
});

describe('overviewFrom', () => {
  it('sorts pairings into the four groups', () => {
    const rows = [
      pairingRow({ id: 'a', role: 'primary', status: 'paused', counterpart_name: 'Miguel' }),
      pairingRow({ id: 'b', role: 'primary', status: 'declined', counterpart_name: null, invited_phone: '+639170000011' }),
      pairingRow({ id: 'c', role: 'invitee', status: 'invited' }),
      pairingRow({ id: 'd', role: 'companion', counterpart_name: 'Zed' }),
      pairingRow({ id: 'e', role: 'companion', counterpart_name: 'Ana' }),
    ].map((r) => pairingFromRow(r)!);
    const o = overviewFrom(rows);
    expect(o.myCompanion?.id).toBe('a');
    expect(o.myRequest?.id).toBe('b');
    expect(o.incoming.map((p) => p.id)).toEqual(['c']);
    expect(o.lookingOutFor.map((p) => p.counterpartName)).toEqual(['Ana', 'Zed']);
  });

  it('is empty for no pairings', () => {
    expect(overviewFrom([])).toEqual({ myCompanion: null, myRequest: null, incoming: [], lookingOutFor: [] });
  });
});

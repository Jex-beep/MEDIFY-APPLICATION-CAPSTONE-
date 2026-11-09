import { validateInvitePhone } from '@/domain/companion-validation';

import type { CompanionErrorCode, CompanionOverview, Pairing, PersonView } from '../companion-types';
import type { Clock, CompanionRepository } from '../repository';
import { COMPANION_MESSAGES } from '../supabase/companion-errors';
import { overviewFrom } from '../supabase/pairing-row-mapper';
import type { Hub } from '../supabase/realtime-hub';
import type { Result } from '../types';

import { MOCK_MIGUEL_PHONE, MOCK_OWN_PHONE } from './companion-scenarios';
import type { CompanionStoreData, MockCompanionStore } from './mock-companion-store';

type CompanionResult<T> = Result<T, CompanionErrorCode>;

/** The mock's rate limit: the sixth request in a session is refused (D2: 5 per 24 h). */
export const MOCK_INVITE_LIMIT = 5;

const fail = <T>(code: CompanionErrorCode, message: string): CompanionResult<T> => ({
  ok: false,
  error: { code, message },
});
const NOT_FOUND = fail<never>('NOT_FOUND', COMPANION_MESSAGES.notFound);
const DONE: CompanionResult<null> = { ok: true, data: null };

const isLive = (p: Pairing) => p.status === 'active' || p.status === 'paused';

/** Plays the pairing RPCs (D3, D15) on the in-memory companion store. */
export class MockCompanionRepository implements CompanionRepository {
  private seq = 0;
  private readonly store: MockCompanionStore;
  private readonly hub: Hub;
  private readonly clock: Clock;

  constructor(store: MockCompanionStore, hub: Hub, clock: Clock) {
    this.store = store;
    this.hub = hub;
    this.clock = clock;
  }

  async overview(): Promise<CompanionOverview> {
    await Promise.resolve();
    return overviewFrom(this.store.get().pairings);
  }

  async invite(phone: string): Promise<CompanionResult<{ invitedPhone: string }>> {
    await Promise.resolve();
    const checked = validateInvitePhone(phone);
    if ('error' in checked) return fail('INVALID_PHONE', checked.error);
    const data = this.store.get();
    const companion = overviewFrom(data.pairings).myCompanion;
    if (checked.phone === MOCK_OWN_PHONE) return fail('OWN_NUMBER', COMPANION_MESSAGES.ownNumber);
    if (checked.phone === MOCK_MIGUEL_PHONE && companion?.counterpartName === 'Miguel') {
      return fail('ALREADY_COMPANION', 'Miguel is already your companion.');
    }
    if (data.invitesSent >= MOCK_INVITE_LIMIT) return fail('RATE_LIMITED', COMPANION_MESSAGES.rateLimited);
    const request: Pairing = {
      id: `mock-request-${++this.seq}`,
      role: 'primary',
      status: 'invited',
      counterpartName: null,
      invitedPhone: checked.phone,
      invitedAt: this.clock.now(),
      respondedAt: null,
      pausedAt: null,
      activeSince: null,
      isCounterpartActive: false,
    };
    // The new request replaces any outstanding one.
    this.write((d) => ({
      ...d,
      invitesSent: d.invitesSent + 1,
      pairings: [...d.pairings.filter((p) => !(p.role === 'primary' && !isLive(p))), request],
    }));
    return { ok: true, data: { invitedPhone: checked.phone } };
  }

  async respond(pairingId: string, accept: boolean): Promise<CompanionResult<null>> {
    await Promise.resolve();
    const request = this.find(pairingId, 'invitee');
    if (!request) return NOT_FOUND;
    const now = this.clock.now();
    const answered: Pairing = accept
      ? { ...request, role: 'companion', status: 'active', respondedAt: now, activeSince: now }
      : request;
    this.write((d) => ({
      ...d,
      pairings: accept ? d.pairings.map((p) => (p.id === pairingId ? answered : p)) : d.pairings.filter((p) => p.id !== pairingId),
      people: accept ? { ...d.people, [pairingId]: { name: request.counterpartName ?? '', medicines: [], doses: [] } } : d.people,
    }));
    return DONE;
  }

  /** Dev and test control: someone accepts the mock user's request (replacement on accept, D2). */
  acceptMyRequest(name: string): CompanionResult<null> {
    const request = this.store.get().pairings.find((p) => p.role === 'primary' && p.status === 'invited');
    if (!request) return NOT_FOUND;
    const now = this.clock.now();
    this.write((d) => ({
      ...d,
      pairings: d.pairings
        .filter((p) => !(p.role === 'primary' && isLive(p)))
        .map((p) =>
          p.id === request.id
            ? { ...p, status: 'active', counterpartName: name, invitedPhone: null, respondedAt: now, activeSince: now, isCounterpartActive: true }
            : p,
        ),
    }));
    return DONE;
  }

  pause(id: string): Promise<CompanionResult<null>> {
    return this.setOwn(id, 'active', (p) => ({ ...p, status: 'paused', pausedAt: this.clock.now() }));
  }

  resume(id: string): Promise<CompanionResult<null>> {
    return this.setOwn(id, 'paused', (p) => ({ ...p, status: 'active', pausedAt: null, activeSince: this.clock.now() }));
  }

  async end(pairing: Pairing): Promise<CompanionResult<null>> {
    await Promise.resolve();
    const found = pairing.role === 'invitee' ? undefined : this.find(pairing.id, pairing.role);
    if (!found) return NOT_FOUND;
    this.write((d) => ({ ...d, pairings: d.pairings.filter((p) => p.id !== found.id) }));
    return DONE;
  }

  async viewPerson(pairingId: string): Promise<CompanionResult<PersonView>> {
    await Promise.resolve();
    const pairing = this.find(pairingId, 'companion');
    const person = this.store.get().people[pairingId];
    if (!pairing || pairing.status !== 'active' || !pairing.isCounterpartActive || !person) return NOT_FOUND;
    return { ok: true, data: { pairingId, ...person } };
  }

  subscribe(listener: () => void): () => void {
    return this.hub.listen(listener);
  }

  private find(id: string, role: Pairing['role']): Pairing | undefined {
    return this.store.get().pairings.find((p) => p.id === id && p.role === role);
  }

  private async setOwn(
    id: string,
    from: Pairing['status'],
    change: (p: Pairing) => Pairing,
  ): Promise<CompanionResult<null>> {
    await Promise.resolve();
    const found = this.find(id, 'primary');
    if (!found || found.status !== from) return NOT_FOUND;
    this.write((d) => ({ ...d, pairings: d.pairings.map((p) => (p.id === id ? change(p) : p)) }));
    return DONE;
  }

  private write(fn: (data: CompanionStoreData) => CompanionStoreData): void {
    this.store.update(fn);
    this.hub.emit();
  }
}

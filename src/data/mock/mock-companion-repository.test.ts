import { createLocalHub } from '../supabase/realtime-hub';

import {
  buildCompanionScenario,
  ELENA_PAIRING_ID,
  ELENA_REQUEST_ID,
  MIGUEL_PAIRING_ID,
} from './companion-scenarios';
import { MOCK_INVITE_LIMIT, MockCompanionRepository } from './mock-companion-repository';
import { MockCompanionStore } from './mock-companion-store';
import { MockNoticeRepository } from './mock-notice-repository';
import { at, DAY } from './test-helpers';

function setup(name: 'companions' | 'morning' | 'empty' = 'companions') {
  const store = new MockCompanionStore(buildCompanionScenario(name, DAY));
  const hub = createLocalHub();
  const clock = { now: () => at(20, 20) };
  const listener = jest.fn();
  hub.listen(listener);
  return {
    store,
    listener,
    repo: new MockCompanionRepository(store, hub, clock),
    notices: new MockNoticeRepository(store, hub, clock),
  };
}

describe('MockCompanionRepository (it-4 D15)', () => {
  it('refuses invalid, own and current-companion numbers', async () => {
    const { repo } = setup();
    expect(await repo.invite('')).toMatchObject({ ok: false, error: { code: 'INVALID_PHONE' } });
    expect(await repo.invite('0917 555 0134')).toMatchObject({ ok: false, error: { code: 'OWN_NUMBER' } });
    expect(await repo.invite('0917 000 0002')).toEqual({
      ok: false,
      error: { code: 'ALREADY_COMPANION', message: 'Miguel is already your companion.' },
    });
  });

  it('replaces the outstanding request and rate-limits the sixth', async () => {
    const { repo, listener } = setup();
    for (let i = 0; i < MOCK_INVITE_LIMIT; i += 1) {
      expect((await repo.invite(`0917 000 009${i}`)).ok).toBe(true);
    }
    const overview = await repo.overview();
    expect(overview.myRequest?.invitedPhone).toBe('+639170000094');
    expect(listener).toHaveBeenCalledTimes(MOCK_INVITE_LIMIT);
    expect(await repo.invite('0917 000 0099')).toMatchObject({ ok: false, error: { code: 'RATE_LIMITED' } });
  });

  it('accepts and declines incoming requests', async () => {
    const accepted = setup();
    expect((await accepted.repo.respond(ELENA_REQUEST_ID, true)).ok).toBe(true);
    const after = await accepted.repo.overview();
    expect(after.incoming).toEqual([]);
    expect(after.lookingOutFor.map((p) => p.id)).toContain(ELENA_REQUEST_ID);
    const declined = setup();
    await declined.repo.respond(ELENA_REQUEST_ID, false);
    expect((await declined.repo.overview()).incoming).toEqual([]);
    expect((await declined.repo.respond('missing', true)).ok).toBe(false);
  });

  it('replaces the live companion when the request is accepted (D2)', async () => {
    const { repo } = setup();
    expect(repo.acceptMyRequest('Lito').ok).toBe(true);
    const overview = await repo.overview();
    expect(overview.myCompanion?.counterpartName).toBe('Lito');
    expect(overview.myRequest).toBeNull();
    expect(repo.acceptMyRequest('Again').ok).toBe(false);
  });

  it('pauses, resumes and ends, and tracks the companion claim', async () => {
    const { repo, store } = setup('morning');
    expect(store.companionActiveSince()).toBeDefined();
    await repo.pause(MIGUEL_PAIRING_ID);
    expect((await repo.overview()).myCompanion?.status).toBe('paused');
    expect(store.companionActiveSince()).toBeUndefined();
    expect((await repo.pause(MIGUEL_PAIRING_ID)).ok).toBe(false);
    await repo.resume(MIGUEL_PAIRING_ID);
    expect(store.companionActiveSince()).toEqual(at(20, 20));
    const miguel = (await repo.overview()).myCompanion!;
    await repo.end(miguel);
    expect((await repo.overview()).myCompanion).toBeNull();
    expect((await repo.end(miguel)).ok).toBe(false);
  });

  it('shows a person only while their pairing is active, and steps back', async () => {
    const { repo } = setup();
    const view = await repo.viewPerson(ELENA_PAIRING_ID);
    expect(view.ok && view.data.name).toBe('Elena');
    expect(view.ok && view.data.doses.map((d) => d.state)).toEqual(['taken', 'notConfirmed', 'notYetOpen']);
    const elena = (await repo.overview()).lookingOutFor[0];
    expect((await repo.end(elena)).ok).toBe(true);
    expect((await repo.viewPerson(ELENA_PAIRING_ID)).ok).toBe(false);
    expect((await repo.end({ ...elena, role: 'invitee' })).ok).toBe(false);
  });

  it('has no companion in the empty scenario', async () => {
    const { repo, store } = setup('empty');
    expect((await repo.overview()).myCompanion).toBeNull();
    expect(store.companionActiveSince()).toBeUndefined();
  });
});

describe('MockNoticeRepository', () => {
  it('lists newest first and marks read', async () => {
    const { notices, listener } = setup();
    const list = await notices.list();
    expect(list.map((n) => n.readAt === null)).toEqual([true, false, false]);
    await notices.markRead([]);
    expect(listener).not.toHaveBeenCalled();
    await notices.markRead([list[0].id]);
    expect((await notices.list()).every((n) => n.readAt !== null)).toBe(true);
    expect(listener).toHaveBeenCalledTimes(1);
    const unsubscribe = notices.subscribe(() => {});
    unsubscribe();
  });
});

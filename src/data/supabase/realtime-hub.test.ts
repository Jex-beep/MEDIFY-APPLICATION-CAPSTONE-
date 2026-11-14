import { createLocalHub, RealtimeHub, type ChannelLike, type RealtimeClientLike } from './realtime-hub';

function fakeClient() {
  const channels: { name: string; filters: Record<string, string>[]; handlers: (() => void)[]; channel: ChannelLike }[] = [];
  const removed: ChannelLike[] = [];
  const client: RealtimeClientLike = {
    channel(name) {
      const entry = { name, filters: [] as Record<string, string>[], handlers: [] as (() => void)[], channel: null as unknown as ChannelLike };
      const channel: ChannelLike = {
        on(_type, filter, handler) {
          entry.filters.push(filter);
          entry.handlers.push(() => handler({}));
          return channel;
        },
        subscribe: jest.fn(),
      };
      entry.channel = channel;
      channels.push(entry);
      return channel;
    },
    removeChannel(channel) {
      removed.push(channel);
    },
  };
  return { client, channels, removed };
}

describe('RealtimeHub (plan D10)', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('subscribes once with the owner filter on doses and medicines', () => {
    const { client, channels } = fakeClient();
    const hub = new RealtimeHub(() => client);
    hub.start('user-1');
    hub.start('user-1');
    expect(channels).toHaveLength(1);
    expect(channels[0].name).toBe('medify-user-1-1');
    const owned = (table: string, filter: string) =>
      (['INSERT', 'UPDATE'] as const).map((event) => ({ event, schema: 'public', table, filter }));
    expect(channels[0].filters).toEqual([
      ...owned('dose_events', 'owner_id=eq.user-1'),
      ...owned('medications', 'owner_id=eq.user-1'),
      ...owned('as_needed_intakes', 'owner_id=eq.user-1'),
      ...owned('pairings', 'primary_user_id=eq.user-1'),
      ...owned('pairings', 'companion_id=eq.user-1'),
      ...owned('notices', 'recipient_id=eq.user-1'),
      ...owned('pairing_signals', 'companion_id=eq.user-1'),
      { event: 'INSERT', schema: 'public', table: 'inventory' },
      { event: 'UPDATE', schema: 'public', table: 'inventory' },
    ]);
    expect(channels[0].channel.subscribe).toHaveBeenCalledTimes(1);
  });

  it('never subscribes to DELETE or "*" on any table (DELETE skips RLS; it-5 review)', () => {
    const { client, channels } = fakeClient();
    new RealtimeHub(() => client).start('user-1', '+639170000011');
    expect(channels[0].filters.map((f) => f.event).filter((e) => e !== 'INSERT' && e !== 'UPDATE')).toEqual([]);
  });

  it('listens to inventory with no filter (RLS scopes it) and never to its DELETEs (it-5 D9)', () => {
    const { client, channels } = fakeClient();
    const hub = new RealtimeHub(() => client);
    hub.start('user-1', '+639170000011');
    expect(channels).toHaveLength(1);
    const inventory = channels[0].filters.filter((f) => f.table === 'inventory');
    expect(inventory.map((f) => f.event)).toEqual(['INSERT', 'UPDATE']);
    expect(inventory.every((f) => f.filter === undefined)).toBe(true);
  });

  it('adds the invited_phone filter when the number is known, still on one channel (it-4 D13)', () => {
    const { client, channels, removed } = fakeClient();
    const hub = new RealtimeHub(() => client);
    hub.start('user-1');
    hub.start('user-1', '+639170000011');
    hub.start('user-1', '+639170000011');
    expect(channels).toHaveLength(2);
    expect(removed).toEqual([channels[0].channel]);
    const pairingFilters = channels[1].filters.filter((f) => f.table === 'pairings').map((f) => f.filter);
    expect([...new Set(pairingFilters)]).toEqual([
      'primary_user_id=eq.user-1',
      'companion_id=eq.user-1',
      'invited_phone=eq.+639170000011',
    ]);
    expect(channels[1].filters.filter((f) => f.table === 'pairings')).toHaveLength(6);
  });

  it('debounces a burst of changes into one emit', () => {
    const { client, channels } = fakeClient();
    const hub = new RealtimeHub(() => client, 300);
    const listener = jest.fn();
    hub.listen(listener);
    hub.start('user-1');
    channels[0].handlers[0]();
    channels[0].handlers[1]();
    jest.advanceTimersByTime(299);
    expect(listener).not.toHaveBeenCalled();
    channels[0].handlers[0]();
    jest.advanceTimersByTime(300);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('stop removes the channel and clears a pending emit', () => {
    const { client, channels, removed } = fakeClient();
    const hub = new RealtimeHub(() => client, 300);
    const listener = jest.fn();
    hub.listen(listener);
    hub.start('user-1');
    channels[0].handlers[0]();
    hub.stop();
    jest.advanceTimersByTime(1000);
    expect(listener).not.toHaveBeenCalled();
    expect(removed).toEqual([channels[0].channel]);
    hub.stop();
    expect(removed).toHaveLength(1);
  });

  it("listeners unsubscribe, and emit is immediate for this device's writes", () => {
    const { client } = fakeClient();
    const hub = new RealtimeHub(() => client);
    const listener = jest.fn();
    const unsubscribe = hub.listen(listener);
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('starting for another user replaces the channel', () => {
    const { client, channels, removed } = fakeClient();
    const hub = new RealtimeHub(() => client);
    hub.start('user-1');
    hub.start('user-2');
    expect(channels.map((c) => c.name)).toEqual(['medify-user-1-1', 'medify-user-2-2']);
    expect(removed).toEqual([channels[0].channel]);
  });

  it('a restart never reuses a topic still being removed (it-4 walkthrough bug)', () => {
    // realtime-js hands back the EXISTING channel for a topic until its async removal
    // finishes. Model that: removal only completes when we say so.
    const live = new Map<string, { bindings: string[]; subscribes: number }>();
    const pendingRemoval: string[] = [];
    const client: RealtimeClientLike = {
      channel(name) {
        const entry = live.get(name) ?? { bindings: [], subscribes: 0 };
        live.set(name, entry);
        const channel: ChannelLike & { topic: string } = {
          topic: name,
          on(_type, filter) {
            entry.bindings.push(filter.table);
            return channel;
          },
          subscribe() {
            entry.subscribes += 1;
          },
        };
        return channel;
      },
      removeChannel(channel) {
        pendingRemoval.push((channel as ChannelLike & { topic: string }).topic);
      },
    };
    const hub = new RealtimeHub(() => client);
    hub.start('miguel');
    hub.start('miguel', '+639170000002'); // the second start once the profile (phone) loads
    pendingRemoval.forEach((topic) => live.delete(topic)); // the old channel finishes leaving
    const remaining = [...live.values()];
    expect(remaining).toHaveLength(1);
    expect(remaining[0].bindings).toContain('pairing_signals');
    expect(remaining[0].subscribes).toBe(1);
  });

  it('joins only after the session token is applied, and not at all once stopped', async () => {
    let applyToken: () => void = () => {};
    const order: string[] = [];
    const { client, channels } = fakeClient();
    const authed: RealtimeClientLike = {
      ...client,
      setAuth: () => {
        order.push('setAuth');
        return new Promise<void>((resolve) => (applyToken = resolve));
      },
    };
    const hub = new RealtimeHub(() => authed);
    hub.start('miguel');
    expect(channels[0].channel.subscribe).not.toHaveBeenCalled();
    applyToken();
    await Promise.resolve();
    expect(order).toEqual(['setAuth']);
    expect(channels[0].channel.subscribe).toHaveBeenCalledTimes(1);

    hub.start('rosa');
    hub.stop();
    applyToken();
    await Promise.resolve();
    expect(channels[1].channel.subscribe).not.toHaveBeenCalled();
  });

  it('reloads once on SUBSCRIBED (including a rejoin) and on a channel failure', () => {
    let report: (status: string) => void = () => {};
    const { client } = fakeClient();
    const reporting: RealtimeClientLike = {
      ...client,
      channel(name) {
        const channel = client.channel(name);
        return {
          on: (type, filter, handler) => {
            channel.on(type, filter, handler);
            return reporting.channel(`${name}#`) as ChannelLike;
          },
          subscribe: (callback?: (status: string) => void) => {
            report = callback ?? (() => {});
          },
        };
      },
    };
    const hub = new RealtimeHub(() => reporting);
    const listener = jest.fn();
    hub.listen(listener);
    hub.start('miguel');
    report('SUBSCRIBED');
    report('SUBSCRIBED');
    report('TIMED_OUT');
    report('CHANNEL_ERROR');
    report('CLOSED');
    expect(listener).toHaveBeenCalledTimes(4);
    hub.stop();
    report('SUBSCRIBED');
    expect(listener).toHaveBeenCalledTimes(4);
  });

  it("refreshAuth rejoins with this tab's token on a fresh topic (cross-tab token bug)", async () => {
    const order: string[] = [];
    const { client, channels, removed } = fakeClient();
    const authed: RealtimeClientLike = { ...client, setAuth: () => order.push('setAuth') };
    const hub = new RealtimeHub(() => authed);
    hub.refreshAuth(); // not started: only re-applies the token
    expect(channels).toHaveLength(0);
    hub.start('miguel', '+639170000002');
    hub.refreshAuth();
    expect(order).toEqual(['setAuth', 'setAuth', 'setAuth']);
    expect(removed).toEqual([channels[0].channel]);
    expect(channels.map((c) => c.name)).toEqual(['medify-miguel-1', 'medify-miguel-2']);
    expect(channels[1].filters.map((f) => f.filter)).toContain('invited_phone=eq.+639170000002');
    expect(channels[1].channel.subscribe).toHaveBeenCalledTimes(1);
  });

  it('the local hub (mock mode) only relays emit', () => {
    const hub = createLocalHub();
    const listener = jest.fn();
    const unsubscribe = hub.listen(listener);
    hub.start('x');
    hub.emit();
    hub.stop();
    unsubscribe();
    hub.emit();
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

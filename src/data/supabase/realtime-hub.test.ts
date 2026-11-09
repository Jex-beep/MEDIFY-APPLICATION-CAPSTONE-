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
    expect(channels[0].name).toBe('medify-user-1');
    expect(channels[0].filters).toEqual([
      { event: '*', schema: 'public', table: 'dose_events', filter: 'owner_id=eq.user-1' },
      { event: '*', schema: 'public', table: 'medications', filter: 'owner_id=eq.user-1' },
    ]);
    expect(channels[0].channel.subscribe).toHaveBeenCalledTimes(1);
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
    expect(channels.map((c) => c.name)).toEqual(['medify-user-1', 'medify-user-2']);
    expect(removed).toEqual([channels[0].channel]);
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

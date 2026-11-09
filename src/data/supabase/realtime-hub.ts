/**
 * One realtime channel per signed-in user (plan D10). Changes to the user's doses or medicines
 * on any device trigger a debounced reload signal; this device's own writes call `emit()`
 * directly, so the UI never waits for the round trip. RLS select policies scope the changes to
 * the owner; DELETE events are not filtered, which is harmless for a reload signal.
 */
export const REALTIME_DEBOUNCE_MS = 300;

type ChangeHandler = (payload: unknown) => void;

export interface ChannelLike {
  on(type: 'postgres_changes', filter: Record<string, string>, handler: ChangeHandler): ChannelLike;
  subscribe(): unknown;
}

export interface RealtimeClientLike {
  channel(name: string): ChannelLike;
  removeChannel(channel: ChannelLike): unknown;
}

export interface Hub {
  start(userId: string): void;
  stop(): void;
  listen(listener: () => void): () => void;
  emit(): void;
}

export class RealtimeHub implements Hub {
  private channel: ChannelLike | null = null;
  private userId: string | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners: ReadonlySet<() => void> = new Set();
  private readonly getClient: () => RealtimeClientLike;
  private readonly debounceMs: number;

  constructor(getClient: () => RealtimeClientLike, debounceMs: number = REALTIME_DEBOUNCE_MS) {
    this.getClient = getClient;
    this.debounceMs = debounceMs;
  }

  start(userId: string): void {
    if (this.userId === userId && this.channel) return;
    this.stop();
    const onChange = () => this.schedule();
    const filter = (table: string) => ({
      event: '*',
      schema: 'public',
      table,
      filter: `owner_id=eq.${userId}`,
    });
    const channel = this.getClient()
      .channel(`medify-${userId}`)
      .on('postgres_changes', filter('dose_events'), onChange)
      .on('postgres_changes', filter('medications'), onChange);
    channel.subscribe();
    this.channel = channel;
    this.userId = userId;
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.channel) this.getClient().removeChannel(this.channel);
    this.channel = null;
    this.userId = null;
  }

  listen(listener: () => void): () => void {
    this.listeners = new Set([...this.listeners, listener]);
    return () => {
      this.listeners = new Set([...this.listeners].filter((l) => l !== listener));
    };
  }

  emit(): void {
    this.listeners.forEach((listener) => listener());
  }

  private schedule(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.emit();
    }, this.debounceMs);
  }
}

/** Mock mode: no channel, but listeners still hear `emit()`. */
export function createLocalHub(): Hub {
  let listeners: ReadonlySet<() => void> = new Set();
  return {
    start: () => {},
    stop: () => {},
    listen: (listener) => {
      listeners = new Set([...listeners, listener]);
      return () => {
        listeners = new Set([...listeners].filter((l) => l !== listener));
      };
    },
    emit: () => listeners.forEach((listener) => listener()),
  };
}

/**
 * One realtime channel per signed-in user (plan D10, it-4 D13). Changes to the user's doses or medicines
 * on any device trigger a debounced reload signal; this device's own writes call `emit()`
 * directly, so the UI never waits for the round trip. RLS select policies scope INSERT and
 * UPDATE events to the owner. DELETE events are never subscribed: Realtime does not check them
 * against RLS, so they would carry other accounts' row ids (it-5 review). Every delete in the
 * schema comes with an INSERT/UPDATE on a subscribed row (the medicine, the pairing), which
 * triggers the same reload.
 */
export const REALTIME_DEBOUNCE_MS = 300;

type ChangeHandler = (payload: unknown) => void;

export type ChannelStatus = 'SUBSCRIBED' | 'CHANNEL_ERROR' | 'TIMED_OUT' | 'CLOSED' | (string & {});

export interface ChannelLike {
  on(type: 'postgres_changes', filter: Record<string, string>, handler: ChangeHandler): ChannelLike;
  subscribe(callback?: (status: ChannelStatus) => void): unknown;
}

/** Statuses after which anything may have been missed, so screens reload once. */
const RELOAD_ON: ReadonlySet<string> = new Set(['SUBSCRIBED', 'CHANNEL_ERROR', 'TIMED_OUT']);

export interface RealtimeClientLike {
  channel(name: string): ChannelLike;
  removeChannel(channel: ChannelLike): unknown;
  /**
   * Applies the signed-in session's token to the socket. Joining before it is applied would
   * scope RLS-filtered changes to no one. supabase-js also re-applies it on token refresh.
   */
  setAuth?(): unknown;
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return typeof value === 'object' && value !== null && typeof (value as PromiseLike<unknown>).then === 'function';
}

export interface Hub {
  /** `phone` (E.164) also listens for requests addressed to the caller's number. */
  start(userId: string, phone?: string | null): void;
  /**
   * Re-applies THIS tab's session token to the socket. Another tab of the same browser can
   * push its own token here through GoTrue's cross-tab broadcast; RLS would then scope every
   * event to the other account and this tab would hear nothing.
   */
  refreshAuth(): void;
  stop(): void;
  listen(listener: () => void): () => void;
  emit(): void;
}

export class RealtimeHub implements Hub {
  private channel: ChannelLike | null = null;
  private userId: string | null = null;
  private phone: string | null = null;
  /** Each start gets its own topic (see start()). */
  private sequence = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private listeners: ReadonlySet<() => void> = new Set();
  private readonly getClient: () => RealtimeClientLike;
  private readonly debounceMs: number;

  constructor(getClient: () => RealtimeClientLike, debounceMs: number = REALTIME_DEBOUNCE_MS) {
    this.getClient = getClient;
    this.debounceMs = debounceMs;
  }

  start(userId: string, phone: string | null = null): void {
    if (this.userId === userId && this.phone === phone && this.channel) return;
    this.stop();
    const onChange = () => this.schedule();
    const EVENTS = ['INSERT', 'UPDATE'] as const;
    const filter = (table: string, column: string, value: string) =>
      EVENTS.map((event) => ({ event, schema: 'public', table, filter: `${column}=eq.${value}` }));
    // One channel. Companion changes (it-4 D13): my pairings either way, requests to my
    // verified number ("+" needs no escaping in a filter value), my notices, and the signals
    // of the people I look out for. RLS scopes every event to what I may read.
    const filters = [
      ...filter('dose_events', 'owner_id', userId),
      ...filter('medications', 'owner_id', userId),
      // As-needed intakes (it-9): recorded or undone on another device.
      ...filter('as_needed_intakes', 'owner_id', userId),
      ...filter('pairings', 'primary_user_id', userId),
      ...filter('pairings', 'companion_id', userId),
      ...(phone ? filter('pairings', 'invited_phone', phone) : []),
      ...filter('notices', 'recipient_id', userId),
      ...filter('pairing_signals', 'companion_id', userId),
      // Supply (it-5 D4/D9): inventory has no owner column, so there is no filter. Realtime
      // checks the inventory RLS policy per subscriber, so each account hears only its own.
      ...EVENTS.map((event) => ({ event, schema: 'public', table: 'inventory' })),
    ];
    // A fresh topic every time: removeChannel() is asynchronous, and realtime-js returns the
    // EXISTING channel for a topic it still holds. Reusing "medify-{user}" on a restart (the
    // second start, once the phone is known) bound everything to the channel being torn down,
    // which left the session with no realtime at all (it-4 walkthrough bug).
    this.sequence += 1;
    const client = this.getClient();
    const channel = filters.reduce(
      (ch, f) => ch.on('postgres_changes', f, onChange),
      client.channel(`medify-${userId}-${this.sequence}`),
    );
    this.channel = channel;
    this.userId = userId;
    this.phone = phone;
    // Join only once the session token is on the socket, and only if still current.
    // On (re)join or a channel failure, changes may have been missed: reload once.
    const join = () => {
      if (this.channel !== channel) return;
      channel.subscribe((status) => {
        if (this.channel === channel && RELOAD_ON.has(status)) this.emit();
      });
    };
    const auth = client.setAuth?.();
    if (isThenable(auth)) auth.then(join, join);
    else join();
  }

  refreshAuth(): void {
    // Pushing a corrected token onto a joined channel is applied lazily by the server, so
    // rejoin on a fresh topic; start() applies this tab's token before joining.
    const { userId, phone } = this;
    if (!userId) {
      void this.getClient().setAuth?.();
      return;
    }
    this.stop();
    this.start(userId, phone);
  }

  stop(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    if (this.channel) this.getClient().removeChannel(this.channel);
    this.channel = null;
    this.userId = null;
    this.phone = null;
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
    refreshAuth: () => {},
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

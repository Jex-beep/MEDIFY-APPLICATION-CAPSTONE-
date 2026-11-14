import type { DoseView } from '@/data/types';
import {
  desiredReminders,
  planReminders,
  readScheduled,
  REMINDER_HORIZON_MS,
  REMINDER_LOOKBACK_MS,
  reminderId,
  staleDelivered,
  type ScheduledReminder,
} from '@/domain/reminders';
import type { DeviceNotification, Notifier } from '@/lib/notifications/notifier';
import type { ReminderSettingsStorage } from '@/lib/reminder-settings-storage';

/**
 * `checking` until the first look at the phone; `ask`: not chosen yet, or the system can still
 * be asked; `blocked`: only the phone's settings can allow notifications (it-10 D6).
 */
export type ReminderStatus = 'unsupported' | 'checking' | 'ask' | 'on' | 'off' | 'blocked';

export interface ReminderState {
  status: ReminderStatus;
  isBusy: boolean;
  /** The last attempt to bring the phone's reminders up to date did not fully work. */
  lastSyncFailed: boolean;
  /**
   * The person turned reminders on for this phone. With `blocked` it means reminders they
   * asked for have stopped (the permission was taken away), which Today must say.
   */
  isWanted: boolean;
}

export interface ReminderDeps {
  notifier: Notifier;
  doses: { listBetween(from: Date, to: Date): Promise<DoseView[]> };
  settings: ReminderSettingsStorage;
  now(): Date;
}

export interface ReminderController {
  getState(): ReminderState;
  subscribe(listener: () => void): () => void;
  /** The signed-in, active account whose doses are reminded. Another account is cleared first. */
  bind(ownerId: string): Promise<void>;
  /** Sign-out, account switch, deactivation: nothing stays scheduled or in the tray. */
  clear(): Promise<void>;
  /** Brings the phone in line with the server's doses. One run at a time. */
  sync(): Promise<void>;
  /** Just confirmed or skipped on this phone: its reminder goes at once (FR-29). */
  doseHandled(doseId: string): Promise<void>;
  turnOn(): Promise<ReminderStatus>;
  turnOff(): Promise<void>;
}

function ours(items: readonly DeviceNotification[]): ScheduledReminder[] {
  return items.map(readScheduled).filter((r): r is ScheduledReminder => r !== null);
}

/** Runs a device call; true when it worked. A failing call never stops the others. */
async function attempt(call: () => Promise<unknown>): Promise<boolean> {
  try {
    await call();
    return true;
  } catch {
    return false;
  }
}

/**
 * Keeps the phone's scheduled reminders equal to what the server's dose rows call for
 * (it-10 D5). Pure apart from its injected dependencies. Safety rules:
 *  - a failed read changes nothing (an offline phone keeps its reminders);
 *  - after clear(), a run that started earlier schedules nothing more;
 *  - a dose handled during a run is never re-added by that run.
 */
export function createReminderController(deps: ReminderDeps): ReminderController {
  const { notifier } = deps;
  const isSupported = notifier.isSupported;
  let state: ReminderState = {
    status: isSupported ? 'checking' : 'unsupported',
    isBusy: false,
    lastSyncFailed: false,
    isWanted: false,
  };
  const listeners = new Set<() => void>();
  let ownerId: string | null = null;
  let generation = 0;
  let running: Promise<void> | null = null;
  let clearing: Promise<void> | null = null;
  let isRerunWanted = false;
  /** undefined: not read yet. */
  let choice: boolean | null | undefined;
  const handled = new Set<string>();

  function patch(change: Partial<ReminderState>): void {
    state = { ...state, ...change };
    listeners.forEach((listener) => listener());
  }

  async function readChoice(): Promise<boolean | null> {
    if (choice !== undefined) return choice;
    try {
      choice = await deps.settings.read();
      return choice;
    } catch {
      return null; // Not remembered: read again next time.
    }
  }

  /** Null when the phone could not be asked: nothing is decided on a guess. */
  async function resolveStatus(): Promise<ReminderStatus | null> {
    const chosen = await readChoice();
    if (chosen === false) return 'off';
    try {
      const permission = await notifier.getPermission();
      if (permission.isGranted) return chosen === true ? 'on' : 'ask';
      return permission.canAskAgain ? 'ask' : 'blocked';
    } catch {
      return null;
    }
  }

  async function apply(doses: readonly DoseView[], owner: string, gen: number): Promise<boolean> {
    const now = deps.now();
    const desired = desiredReminders(doses, owner, now).filter((r) => !handled.has(r.doseId));
    const plan = planReminders(desired, ours(await notifier.listScheduled()));
    let isComplete = true;
    for (const identifier of plan.cancel) {
      if (gen !== generation) return false;
      isComplete = (await attempt(() => notifier.cancel(identifier))) && isComplete;
    }
    for (const reminder of plan.schedule) {
      if (gen !== generation) return false;
      if (handled.has(reminder.doseId)) continue;
      isComplete = (await attempt(() => notifier.schedule(reminder))) && isComplete;
    }
    // Handled while this run was scheduling: make sure none slipped in.
    for (const doseId of handled) await attempt(() => notifier.cancel(reminderId(doseId)));
    if (gen !== generation) return false;
    await attempt(async () => {
      const stale = staleDelivered(ours(await notifier.listDelivered()), doses, owner, now);
      for (const identifier of stale) await attempt(() => notifier.dismiss(identifier));
    });
    return isComplete;
  }

  async function runOnce(): Promise<void> {
    const gen = generation;
    const owner = ownerId;
    handled.clear();
    const status = await resolveStatus();
    if (gen !== generation) return;
    if (status === null) return patch({ lastSyncFailed: true });
    const isWanted = choice === true;
    if (status !== state.status || isWanted !== state.isWanted) patch({ status, isWanted });
    // No bound account (signed out, or the session is still loading): only clear() removes.
    if (!owner) return;
    if (status !== 'on') {
      await attempt(() => notifier.clearAll());
      return;
    }
    const now = deps.now().getTime();
    let isComplete = false;
    try {
      const doses = await deps.doses.listBetween(new Date(now - REMINDER_LOOKBACK_MS), new Date(now + REMINDER_HORIZON_MS));
      if (gen !== generation) return;
      isComplete = await apply(doses, owner, gen);
    } catch {
      isComplete = false; // The read failed: what is scheduled stays.
    }
    if (gen === generation && state.lastSyncFailed === isComplete) patch({ lastSyncFailed: !isComplete });
  }

  function sync(): Promise<void> {
    if (!isSupported) return Promise.resolve();
    if (running) {
      isRerunWanted = true;
      return running;
    }
    running = (async () => {
      try {
        do {
          isRerunWanted = false;
          await runOnce();
        } while (isRerunWanted);
      } finally {
        running = null;
      }
    })();
    return running;
  }

  /** Stops any run from scheduling more, waits for it, then removes everything. */
  async function stopAndRemoveAll(): Promise<void> {
    generation += 1;
    handled.clear();
    if (running) await attempt(() => running ?? Promise.resolve());
    await attempt(() => notifier.clearAll());
  }

  function clear(): Promise<void> {
    if (!isSupported) return Promise.resolve();
    ownerId = null;
    const previous = clearing;
    const next: Promise<void> = (async () => {
      if (previous) await previous;
      await stopAndRemoveAll();
    })().finally(() => {
      if (clearing === next) clearing = null;
    });
    clearing = next;
    return next;
  }

  return {
    getState: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    bind: async (nextOwner) => {
      if (!isSupported) return;
      if (ownerId && ownerId !== nextOwner) void clear();
      // Bound at once, so a clear() that comes after this call always wins.
      ownerId = nextOwner;
      if (clearing) await clearing;
      if (ownerId !== nextOwner) return;
      await sync();
    },
    clear,
    sync,
    doseHandled: async (doseId) => {
      if (!isSupported) return;
      handled.add(doseId);
      const identifier = reminderId(doseId);
      await attempt(() => notifier.cancel(identifier));
      await attempt(() => notifier.dismiss(identifier));
    },
    turnOn: async () => {
      if (!isSupported) return state.status;
      patch({ isBusy: true });
      await attempt(() => notifier.requestPermission());
      choice = true;
      await attempt(() => deps.settings.write(true));
      await sync();
      patch({ isBusy: false });
      return state.status;
    },
    turnOff: async () => {
      if (!isSupported) return;
      choice = false;
      patch({ status: 'off', isWanted: false });
      await attempt(() => deps.settings.write(false));
      await stopAndRemoveAll();
    },
  };
}

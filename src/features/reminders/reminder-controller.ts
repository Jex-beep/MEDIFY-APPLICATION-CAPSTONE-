import type { DoseView } from '@/data/types';
import { REMINDER_HORIZON_MS, REMINDER_LOOKBACK_MS, reminderId } from '@/domain/reminders';

import { applyReminders, attempt, remindedKey } from './reminder-apply';
import type { ExactAlarmStatus, ReminderController, ReminderDeps, ReminderState, ReminderStatus } from './reminder-state';

export type {
  ExactAlarmStatus,
  ReminderController,
  ReminderDeps,
  ReminderState,
  ReminderStatus,
} from './reminder-state';

/**
 * Keeps the phone's scheduled reminders equal to what the server's dose rows call for
 * (it-10 D5). Pure apart from its injected dependencies. Safety rules:
 *  - a failed read changes nothing (an offline phone keeps its reminders);
 *  - after clear(), a run that started earlier schedules nothing more;
 *  - a dose handled during a run is never re-added by that run;
 *  - a dose that came due during a slow run gets one catch-up reminder, never two (it-19 D3).
 */
export function createReminderController(deps: ReminderDeps): ReminderController {
  const { notifier } = deps;
  const isSupported = notifier.isSupported;
  let state: ReminderState = {
    status: isSupported ? 'checking' : 'unsupported',
    isBusy: false,
    lastSyncFailed: false,
    isWanted: false,
    exactAlarms: 'unknown',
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
  /** Every dose + due instant this phone scheduled a reminder for (it-19 D3). */
  const reminded = new Set<string>();
  /** Part of each reminder's signature; an unreadable check keeps the last known value. */
  let isExact = false;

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

  /** A failed read changes nothing but the shown status. */
  async function readExactAlarms(): Promise<ExactAlarmStatus> {
    try {
      const access = await notifier.getExactAlarms();
      isExact = access.isAllowed;
      if (access.isAllowed) return 'allowed';
      return access.canAsk ? 'notAllowed' : 'unknown';
    } catch {
      return 'unknown';
    }
  }

  function apply(doses: readonly DoseView[], owner: string, gen: number): Promise<boolean> {
    return applyReminders({
      notifier,
      doses,
      owner,
      now: deps.now(),
      isExact,
      handled,
      reminded,
      onScheduled: (r) => reminded.add(remindedKey(r.doseId, r.dueAt)),
      isCurrent: () => gen === generation,
    });
  }

  async function runOnce(): Promise<void> {
    const gen = generation;
    const owner = ownerId;
    handled.clear();
    const status = await resolveStatus();
    if (gen !== generation) return;
    if (status === null) return patch({ lastSyncFailed: true });
    const isWanted = choice === true;
    const exactAlarms = await readExactAlarms();
    if (gen !== generation) return;
    if (status !== state.status || isWanted !== state.isWanted || exactAlarms !== state.exactAlarms) {
      patch({ status, isWanted, exactAlarms });
    }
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
    reminded.clear();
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
    allowExactAlarms: async () => {
      if (!isSupported) return;
      await attempt(() => notifier.openExactAlarmSettings());
      await sync();
    },
  };
}

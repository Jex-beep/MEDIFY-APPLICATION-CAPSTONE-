import { useSyncExternalStore } from 'react';

/**
 * "Has this install shown the onboarding slides?" (it-8 D11). A small module store so the root
 * layout and the slides share one answer. Never blocks sign-in: an unreadable flag counts as
 * seen, and a failed write only means the slides may show again next launch.
 */

export type OnboardingState = 'loading' | 'seen' | 'unseen';

export interface FlagStorage {
  read(): Promise<boolean>;
  write(): Promise<void>;
}

let state: OnboardingState = 'loading';
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

function set(next: OnboardingState): void {
  if (next === state) return;
  state = next;
  listeners.forEach((listener) => listener());
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSnapshot(): OnboardingState {
  return state;
}

/** Reads the flag once per launch; later calls share the first read. */
export function loadOnboardingSeen(storage: FlagStorage): Promise<void> {
  if (!loading) {
    loading = storage.read().then(
      (seen) => {
        if (state === 'loading') set(seen ? 'seen' : 'unseen');
      },
      () => set('seen'),
    );
  }
  return loading;
}

/** Skip or Get started: remembered at once in memory, then written (best effort). */
export async function markOnboardingSeen(storage: FlagStorage): Promise<void> {
  set('seen');
  try {
    await storage.write();
  } catch {
    // Harmless: the slides show once more on the next launch.
  }
}

export function useOnboardingSeen(): OnboardingState {
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}

/** Tests only: back to a fresh launch. */
export function resetOnboardingFlagForTests(): void {
  state = 'loading';
  loading = null;
  listeners.clear();
}

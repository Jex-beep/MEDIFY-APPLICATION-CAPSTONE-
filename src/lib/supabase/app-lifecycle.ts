/**
 * Foreground / background handling (plan D10). Native: coming to the foreground restarts the
 * token refresh loop and asks Today to reload; going to the background stops the loop (Supabase
 * startAutoRefresh guidance). Web: a tab becoming visible asks Today to reload.
 */
export interface LifecycleTargets {
  platform: 'web' | 'native';
  appState: {
    addEventListener(type: 'change', listener: (state: string) => void): { remove(): void };
  };
  /** Web only. */
  document?: {
    visibilityState: string;
    addEventListener(type: 'visibilitychange', listener: () => void): void;
    removeEventListener(type: 'visibilitychange', listener: () => void): void;
  };
}

export interface LifecycleHandlers {
  onForeground(): void;
  startAutoRefresh(): void;
  stopAutoRefresh(): void;
}

/** Starts listening and returns the cleanup. */
export function watchAppLifecycle(targets: LifecycleTargets, handlers: LifecycleHandlers): () => void {
  const doc = targets.document;
  if (targets.platform === 'web') {
    if (!doc) return () => {};
    const onVisibility = () => {
      if (doc.visibilityState === 'visible') handlers.onForeground();
    };
    doc.addEventListener('visibilitychange', onVisibility);
    return () => doc.removeEventListener('visibilitychange', onVisibility);
  }
  const subscription = targets.appState.addEventListener('change', (state) => {
    if (state === 'active') {
      handlers.startAutoRefresh();
      handlers.onForeground();
    } else {
      handlers.stopAutoRefresh();
    }
  });
  return () => subscription.remove();
}

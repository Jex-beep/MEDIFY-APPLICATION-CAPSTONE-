/**
 * Web session storage (plan D11). "Remember me" on: localStorage, so the session survives
 * closing the browser. Off: sessionStorage, so closing the tab signs out. The choice is kept in
 * localStorage['medify.remember']. Covered by the integration test (excluded from coverage).
 */
const REMEMBER_KEY = 'medify.remember';

function hasWindow(): boolean {
  return typeof window !== 'undefined' && typeof window.localStorage !== 'undefined';
}

function isRemembered(): boolean {
  return hasWindow() && window.localStorage.getItem(REMEMBER_KEY) === 'true';
}

function activeStore(): Storage | null {
  if (!hasWindow()) return null;
  return isRemembered() ? window.localStorage : window.sessionStorage;
}

export const sessionStorage = {
  async getItem(key: string): Promise<string | null> {
    return activeStore()?.getItem(key) ?? null;
  },
  async setItem(key: string, value: string): Promise<void> {
    activeStore()?.setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    if (!hasWindow()) return;
    window.localStorage.removeItem(key);
    window.sessionStorage.removeItem(key);
  },
};

/** Called before sign-in, so the new session lands in the chosen store. */
export function setRememberMe(remember: boolean): void {
  if (!hasWindow()) return;
  window.localStorage.setItem(REMEMBER_KEY, remember ? 'true' : 'false');
}

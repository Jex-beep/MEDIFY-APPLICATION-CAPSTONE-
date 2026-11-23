import { MOCK_TIMEZONE } from '../mock/mock-timezone';

import type { AccountProfile, AuthRepository, AuthSession } from './auth-repository';

/** Mock mode (plan D1): "Rosa" is always signed in. */
export const MOCK_PROFILE: AccountProfile = {
  id: 'profile-rosa',
  displayName: 'Rosa',
  phone: null,
  state: 'active',
  deletionDueAt: null,
  email: null,
  isAdmin: false,
  timezone: MOCK_TIMEZONE,
};

/** The `admin` scenario (it-7 D6): an administrator is signed in instead. */
export const MOCK_ADMIN_PROFILE: AccountProfile = {
  ...MOCK_PROFILE,
  id: 'profile-admin-jo',
  displayName: 'Jo Dela Cruz',
  isAdmin: true,
};

/**
 * The signed-in mock account, shared by the mock auth and account repositories. Changes
 * replace the profile (never mutate it) and tell listeners, so AuthProvider re-reads it.
 */
export class MockAuthStore {
  private profile: AccountProfile;
  private readonly listeners = new Set<() => void>();

  constructor(profile: AccountProfile = MOCK_PROFILE) {
    this.profile = profile;
  }

  get(): AccountProfile {
    return this.profile;
  }

  replace(profile: AccountProfile): void {
    this.profile = profile;
    this.listeners.forEach((listener) => listener());
  }

  update(change: Partial<AccountProfile>): AccountProfile {
    this.replace({ ...this.profile, ...change });
    return this.profile;
  }

  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }
}

export class MockAuthRepository implements AuthRepository {
  private readonly store: MockAuthStore;

  constructor(store: MockAuthStore = new MockAuthStore()) {
    this.store = store;
  }

  private session(): AuthSession {
    return { userId: this.store.get().id };
  }

  async getSession() {
    return this.session();
  }

  onSessionChange(listener: (session: AuthSession | null) => void): () => void {
    return this.store.subscribe(() => listener(this.session()));
  }

  async signIn() {
    return { ok: true as const, data: this.session() };
  }

  async signUp(input: { phone: string }) {
    return { ok: true as const, data: { phone: input.phone } };
  }

  async verifyPhone() {
    return { ok: true as const, data: this.session() };
  }

  async replaceCodeSession() {
    return true;
  }

  async resendCode() {
    return { ok: true as const, data: null };
  }

  /** There is no account to leave in mock mode. */
  async signOut(): Promise<void> {}

  async getProfile() {
    return this.store.get();
  }

  async reactivate() {
    return { ok: true as const, data: this.store.update({ state: 'active', deletionDueAt: null, keepUntil: null }) };
  }

  async cancelDeletion() {
    return { ok: true as const, data: this.store.update({ state: 'active', deletionDueAt: null, keepUntil: null }) };
  }
}

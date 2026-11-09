import type { AccountProfile, AuthRepository, AuthSession } from './auth-repository';

/** Mock mode (plan D1): "Rosa" is always signed in and active; nothing can change that. */
export const MOCK_PROFILE: AccountProfile = {
  id: 'profile-rosa',
  displayName: 'Rosa',
  phone: null,
  state: 'active',
  deletionDueAt: null,
};

const SESSION: AuthSession = { userId: MOCK_PROFILE.id };

export class MockAuthRepository implements AuthRepository {
  async getSession() {
    return SESSION;
  }

  onSessionChange(): () => void {
    return () => {};
  }

  async signIn() {
    return { ok: true as const, data: SESSION };
  }

  async signUp(input: { phone: string }) {
    return { ok: true as const, data: { phone: input.phone } };
  }

  async verifyPhone() {
    return { ok: true as const, data: SESSION };
  }

  async resendCode() {
    return { ok: true as const, data: null };
  }

  async signOut(): Promise<void> {}

  async getProfile() {
    return MOCK_PROFILE;
  }

  async reactivate() {
    return { ok: true as const, data: MOCK_PROFILE };
  }

  async cancelDeletion() {
    return { ok: true as const, data: MOCK_PROFILE };
  }
}

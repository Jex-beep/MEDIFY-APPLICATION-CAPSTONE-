import { DELETION_DAYS } from '@/domain/account-copy';

import type { MockAuthStore } from '../auth/mock-auth-repository';
import type { Clock } from '../repository';

import { accountError } from './account-errors';
import type { AccountDetails, AccountRepository, AccountResult } from './account-repository';

/** The demo password (the same as the seeded accounts'). */
export const MOCK_PASSWORD = 'medify-demo';
const DAY_MS = 86_400_000;

/**
 * My Account in mock mode (it-7 D5). Changes the in-memory profile; signing out is a no-op in
 * mock mode, so after deactivating or asking for deletion the it-3 banner shows instead.
 */
export class MockAccountRepository implements AccountRepository {
  private readonly store: MockAuthStore;
  private readonly clock: Clock;
  private password = MOCK_PASSWORD;

  constructor(store: MockAuthStore, clock: Clock) {
    this.store = store;
    this.clock = clock;
  }

  async updateDetails(input: AccountDetails): Promise<AccountResult<AccountDetails>> {
    const name = input.displayName.trim();
    if (name.length === 0 || name.length > 80) return { ok: false, error: accountError('INVALID', 'details') };
    const next = this.store.update({ displayName: name, email: input.email });
    return { ok: true, data: { displayName: next.displayName, email: next.email } };
  }

  async changePassword(input: { currentPassword: string; newPassword: string }): Promise<AccountResult<null>> {
    if (input.currentPassword !== this.password) return { ok: false, error: accountError('WRONG_PASSWORD', 'password') };
    if (input.newPassword === this.password) return { ok: false, error: accountError('SAME_PASSWORD', 'password') };
    this.password = input.newPassword;
    return { ok: true, data: null };
  }

  async deactivate(): Promise<AccountResult<null>> {
    const profile = this.store.get();
    if (profile.isAdmin) return { ok: false, error: accountError('ADMIN_ACCOUNT', 'deactivate') };
    if (profile.state === 'deletionRequested') return { ok: false, error: accountError('STATE_CHANGED', 'deactivate') };
    if (profile.state === 'active') this.store.update({ state: 'deactivated' });
    return { ok: true, data: null };
  }

  async requestDeletion(password: string): Promise<AccountResult<{ deletionDueAt: Date | null }>> {
    const profile = this.store.get();
    if (profile.isAdmin) return { ok: false, error: accountError('ADMIN_ACCOUNT', 'delete') };
    if (password !== this.password) return { ok: false, error: accountError('WRONG_PASSWORD', 'delete') };
    const due = profile.deletionDueAt ?? new Date(this.clock.now().getTime() + DELETION_DAYS * DAY_MS);
    this.store.update({ state: 'deletionRequested', deletionDueAt: due });
    return { ok: true, data: { deletionDueAt: due } };
  }
}

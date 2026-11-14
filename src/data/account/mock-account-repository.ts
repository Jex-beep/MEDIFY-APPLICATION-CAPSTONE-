import { DELETION_DAYS } from '@/domain/account-copy';
import { normalizePhMobile } from '@/lib/phone';

import type { MockAuthStore } from '../auth/mock-auth-repository';
import type { Clock } from '../repository';

import { accountError } from './account-errors';
import type { AccountDetails, AccountRepository, AccountResult } from './account-repository';

/** The demo password (the same as the seeded accounts'). */
export const MOCK_PASSWORD = 'medify-demo';
/** The code every mock number accepts, as the local stack's test numbers do. */
export const MOCK_PHONE_CODE = '123456';
/** Miguel's number: already registered, so it cannot be taken (it-9 D9). */
const TAKEN_PHONES: readonly string[] = ['+639170000002'];
const DAY_MS = 86_400_000;

/**
 * My Account in mock mode (it-7 D5). Changes the in-memory profile; signing out is a no-op in
 * mock mode, so after deactivating or asking for deletion the it-3 banner shows instead.
 */
export class MockAccountRepository implements AccountRepository {
  private readonly store: MockAuthStore;
  private readonly clock: Clock;
  private password = MOCK_PASSWORD;
  /** The number a code was sent to; the profile keeps the old one until it is confirmed. */
  private pendingPhone: string | null = null;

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

  async requestPhoneChange(input: { password: string; newPhone: string }): Promise<AccountResult<{ phone: string }>> {
    const phone = normalizePhMobile(input.newPhone);
    if (!phone) return { ok: false, error: accountError('INVALID', 'phone') };
    const current = this.store.get().phone;
    if (current && normalizePhMobile(current) === phone) return { ok: false, error: accountError('SAME_PHONE', 'phone') };
    if (input.password !== this.password) return { ok: false, error: accountError('WRONG_PASSWORD', 'phone') };
    if (TAKEN_PHONES.includes(phone)) return { ok: false, error: accountError('PHONE_TAKEN', 'phone') };
    this.pendingPhone = phone;
    return { ok: true, data: { phone } };
  }

  async confirmPhoneChange(input: { newPhone: string; code: string }): Promise<AccountResult<{ phone: string }>> {
    const phone = normalizePhMobile(input.newPhone);
    if (!phone || phone !== this.pendingPhone || input.code !== MOCK_PHONE_CODE) {
      return { ok: false, error: accountError('CODE_INVALID', 'phone') };
    }
    this.pendingPhone = null;
    this.store.update({ phone });
    return { ok: true, data: { phone } };
  }

  async resendPhoneChange(newPhone: string): Promise<AccountResult<null>> {
    const phone = normalizePhMobile(newPhone);
    if (!phone) return { ok: false, error: accountError('INVALID', 'phone') };
    if (phone !== this.pendingPhone) return { ok: false, error: accountError('CODE_INVALID', 'phone') };
    return { ok: true, data: null };
  }
}

import { useState, type ReactNode } from 'react';
import { Text } from 'react-native';

import type { AccountRepository } from '@/data/account/account-repository';
import type { AccountProfile } from '@/data/auth/auth-repository';
import { AuthContext, type AuthContextValue } from '@/features/auth/use-auth';
import { useProfile } from '@/hooks/use-profile';
import { normalizePhMobile } from '@/lib/phone';

/** Test helpers for My Account: a stateful auth context and a fake account repository. */

export const ROSA: AccountProfile = {
  id: 'u1',
  displayName: 'Rosa',
  phone: '+639175550134',
  state: 'active',
  deletionDueAt: null,
  email: null,
  isAdmin: false,
  timezone: 'Asia/Manila',
};

export function fakeAccountRepo(over: Partial<AccountRepository> = {}): jest.Mocked<AccountRepository> {
  return {
    updateDetails: jest.fn(async (input) => ({ ok: true as const, data: input })),
    changePassword: jest.fn(async () => ({ ok: true as const, data: null })),
    deactivate: jest.fn(async () => ({ ok: true as const, data: null })),
    requestDeletion: jest.fn(async () => ({ ok: true as const, data: { deletionDueAt: new Date(2026, 11, 15) } })),
    requestPhoneChange: jest.fn(async (input) => ({ ok: true as const, data: { phone: normalizePhMobile(input.newPhone) ?? input.newPhone } })),
    confirmPhoneChange: jest.fn(async (input) => ({ ok: true as const, data: { phone: input.newPhone } })),
    resendPhoneChange: jest.fn(async () => ({ ok: true as const, data: null })),
    ...over,
  } as jest.Mocked<AccountRepository>;
}

/** Shows the name the way the app header reads it (useProfile). */
export function HeaderName() {
  const profile = useProfile();
  return <Text testID="header-name">{profile?.displayName ?? ''}</Text>;
}

export function TestAuth({
  profile,
  endSession,
  children,
}: {
  profile: AccountProfile;
  endSession: AuthContextValue['endSession'];
  children: ReactNode;
}) {
  const [current, setCurrent] = useState(profile);
  const value = {
    status: 'signedIn',
    profile: current,
    needsWelcome: false,
    pendingPhone: null,
    pendingName: null,
    isStatusPromptDismissed: true,
    signedOutNotice: null,
    endSession,
    clearSignedOutNotice: jest.fn(),
    updateProfile: (change: Partial<AccountProfile>) => setCurrent((prev) => ({ ...prev, ...change })),
    reactivate: jest.fn(async () => ({ ok: true, data: { ...current, state: 'active' } })),
    cancelDeletion: jest.fn(async () => ({ ok: true, data: { ...current, state: 'active' } })),
  } as unknown as AuthContextValue;
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

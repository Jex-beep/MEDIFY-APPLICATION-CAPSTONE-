import { act, renderHook } from '@testing-library/react-native';
import type { ReactNode } from 'react';

import type { Pairing } from '@/data/companion-types';

import { CompanionsContext, EMPTY_OVERVIEW, type CompanionsContextValue } from './use-companions';
import { usePairingActions } from './use-pairing-actions';

const missing: Pairing = {
  id: 'pairing-that-was-cancelled',
  role: 'invitee',
  status: 'invited',
  counterpartName: 'Elena',
  invitedPhone: null,
  invitedAt: new Date(),
  respondedAt: null,
  pausedAt: null,
  activeSince: null,
  isCounterpartActive: true,
};

function setup(reload: () => Promise<boolean>) {
  const value: CompanionsContextValue = {
    status: 'ready',
    overview: EMPTY_OVERVIEW,
    notices: [],
    unreadCount: 0,
    incomingCount: 0,
    errorMessage: null,
    reload,
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <CompanionsContext.Provider value={value}>{children}</CompanionsContext.Provider>
  );
  return renderHook(() => usePairingActions(), { wrapper });
}

describe('usePairingActions', () => {
  it('reloads Companions when a request has gone (NOT_FOUND), so the stale card disappears', async () => {
    const reload = jest.fn(async () => true);
    const { result } = await setup(reload);
    let outcome: Awaited<ReturnType<typeof result.current.respond>> | undefined;
    await act(async () => {
      outcome = await result.current.respond(missing, true);
    });
    expect(outcome?.ok).toBe(false);
    expect(!outcome?.ok && outcome?.error.code).toBe('NOT_FOUND');
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('says "done, but not refreshed" when the write worked and the reload did not', async () => {
    const reload = jest.fn(async () => false);
    const { result } = await setup(reload);
    let outcome: Awaited<ReturnType<typeof result.current.pause>> | undefined;
    await act(async () => {
      outcome = await result.current.pause({ ...missing, id: 'pairing-miguel', role: 'primary', status: 'active' });
    });
    expect(!outcome?.ok && outcome?.error.code).toBe('DONE_NOT_REFRESHED');
  });
});

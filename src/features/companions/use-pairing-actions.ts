import { useRef, useState } from 'react';

import { repositories } from '@/data';
import type { CompanionErrorCode, Pairing } from '@/data/companion-types';
import type { Result } from '@/data/types';
import { COMPANION_MESSAGES } from '@/data/supabase/companion-errors';

import { useCompanions } from './use-companions';

type Outcome = Result<null, CompanionErrorCode>;

export interface PairingActions {
  /** The pairing id with a request in flight, or null. */
  busyId: string | null;
  respond(pairing: Pairing, accept: boolean): Promise<Outcome>;
  pause(pairing: Pairing): Promise<Outcome>;
  resume(pairing: Pairing): Promise<Outcome>;
  end(pairing: Pairing): Promise<Outcome>;
}

const BUSY: Outcome = { ok: false, error: { code: 'NOT_FOUND', message: '' } };

/**
 * Pairing writes with one call per tap (a ref blocks a second tap before the busy state
 * renders). After a write, Companions reloads; if that read fails the write still happened,
 * so the answer is DONE_NOT_REFRESHED, never "try again" (D17).
 */
export function usePairingActions(): PairingActions {
  const { companions } = repositories;
  const { reload } = useCompanions();
  const [busyId, setBusyId] = useState<string | null>(null);
  const isRunning = useRef(false);

  const run = async (id: string, call: () => Promise<Outcome>): Promise<Outcome> => {
    if (isRunning.current) return BUSY;
    isRunning.current = true;
    setBusyId(id);
    try {
      const result = await call();
      // NOT_FOUND means the request or arrangement changed elsewhere (cancelled, expired,
      // replaced): refresh so the stale card goes away.
      if (!result.ok && result.error.code === 'NOT_FOUND') void reload();
      if (!result.ok) return result;
      const isFresh = await reload();
      return isFresh
        ? result
        : { ok: false, error: { code: 'DONE_NOT_REFRESHED', message: COMPANION_MESSAGES.doneNotRefreshed } };
    } finally {
      isRunning.current = false;
      setBusyId(null);
    }
  };

  return {
    busyId,
    respond: (p, accept) => run(p.id, () => companions.respond(p.id, accept)),
    pause: (p) => run(p.id, () => companions.pause(p.id)),
    resume: (p) => run(p.id, () => companions.resume(p.id)),
    end: (p) => run(p.id, () => companions.end(p)),
  };
}

import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';

import { repositories } from '@/data';
import type { PersonView } from '@/data/companion-types';
import type { CompanionRepository } from '@/data/repository';

export type PersonViewState =
  | { status: 'loading' }
  | { status: 'ready'; view: PersonView }
  | { status: 'accessLost' }
  | { status: 'error'; message: string };

const LOAD_ERROR = 'We could not reach Medify. Check your internet connection and try again.';

/**
 * A person's medicines and today's doses, view only (FR-25). Re-read on every realtime signal
 * and on focus, so a pause or end shows as lost access at once (D5).
 */
export function usePersonView(pairingId: string, repo: CompanionRepository = repositories.companions) {
  const [state, setState] = useState<PersonViewState>({ status: 'loading' });
  // Only the newest request for the current person may set state; anything after unmount or
  // after the pairing changes is ignored.
  const latest = useRef(0);

  const load = useCallback(async () => {
    const request = ++latest.current;
    const apply = (next: PersonViewState) => {
      if (request === latest.current) setState(next);
    };
    try {
      const result = await repo.viewPerson(pairingId, repositories.clock.now());
      if (result.ok) return apply({ status: 'ready', view: result.data });
      if (result.error.code === 'NOT_FOUND') return apply({ status: 'accessLost' });
      apply({ status: 'error', message: result.error.message });
    } catch {
      apply({ status: 'error', message: LOAD_ERROR });
    }
  }, [pairingId, repo]);

  useEffect(() => {
    const unsubscribe = repo.subscribe(() => void load());
    return () => {
      latest.current += 1; // unmount or a new pairing: drop results still in flight
      unsubscribe();
    };
  }, [repo, load]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return { state, retry: () => void load() };
}

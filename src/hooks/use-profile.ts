import { useEffect, useState } from 'react';

import { repositories } from '@/data';
import type { Profile } from '@/data/types';

/** The signed-in person's profile (mock: "Rosa"). Null while loading or on failure. */
export function useProfile(): Profile | null {
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    let isStale = false;
    const { doses, clock } = repositories;
    const load = async () => {
      try {
        const day = await doses.getDay(clock.now());
        if (!isStale) setProfile(day.profile);
      } catch {
        // The header falls back to "My Account" when the profile cannot load.
        if (!isStale) setProfile(null);
      }
    };
    load();
    const unsubscribe = doses.subscribe(load);
    return () => {
      isStale = true;
      unsubscribe();
    };
  }, []);

  return profile;
}

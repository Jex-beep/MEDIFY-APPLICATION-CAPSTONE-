import type { Profile } from '@/data/types';
import { useAuth } from '@/features/auth/use-auth';

/** The signed-in person's profile (mock: "Rosa"). Null while loading or when signed out. */
export function useProfile(): Profile | null {
  const { profile } = useAuth();
  return profile ? { id: profile.id, displayName: profile.displayName } : null;
}

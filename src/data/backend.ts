import type { AuthRepository } from './auth/auth-repository';
import type { Repositories } from './repository';
import type { Hub } from './supabase/realtime-hub';

/** Everything the app needs from a data source, mock or Supabase (plan D10). */
export interface Backend {
  repositories: Repositories;
  auth: AuthRepository;
  realtime: Hub;
  /** Clears per-session state (the top-up memo) after sign-out. */
  onSignedOut(): void;
  /** Native token refresh loop, tied to the app being in the foreground. */
  autoRefresh: { start(): void; stop(): void };
}

export const systemClock = { now: (): Date => new Date() };

import type { AuthRepository } from './auth/auth-repository';
import type { PasswordResetRepository } from './auth/password-reset-repository';
import type { OfflineHandle } from './offline/offline-sync';
import type { Repositories } from './repository';
import type { Hub } from './supabase/realtime-hub';

/** Everything the app needs from a data source, mock or Supabase (plan D10). */
export interface Backend {
  repositories: Repositories;
  auth: AuthRepository;
  /** "Forgot password?" (it-16 D1): runs beside the session, never on it. */
  passwordReset: PasswordResetRepository;
  realtime: Hub;
  /** Clears per-session state (the top-up memo) after sign-out. */
  onSignedOut(): void;
  /** Native token refresh loop, tied to the app being in the foreground. */
  autoRefresh: { start(): void; stop(): void };
  /** Offline mode (it-11): the phone in Supabase mode; unsupported on the web and in mock mode. */
  offline: OfflineHandle;
}

export const systemClock = { now: (): Date => new Date() };

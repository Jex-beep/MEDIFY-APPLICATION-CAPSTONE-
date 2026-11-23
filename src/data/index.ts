import { resolveDataSource, type DataSource } from '@/lib/supabase/config';

import type { Backend } from './backend';
import { createMockBackend } from './mock';
import { isScenarioName, type ScenarioName } from './mock/scenarios';

export type { ScenarioName } from './mock/scenarios';
export { isScenarioName } from './mock/scenarios';

const DEFAULT_SCENARIO: ScenarioName = 'morning';

/** Validated scenario name from an untrusted value, falling back to the default. */
export function resolveScenario(value: unknown): ScenarioName {
  return isScenarioName(value) ? value : DEFAULT_SCENARIO;
}

// Literal process.env reads, so Expo inlines the public values at build time (plan D1).
// Unit tests always use the mock; the integration test talks to Supabase directly.
const isJest = process.env.JEST_WORKER_ID !== undefined;
const resolved: DataSource = resolveDataSource(
  {
    EXPO_PUBLIC_DATA_SOURCE: isJest ? 'mock' : process.env.EXPO_PUBLIC_DATA_SOURCE,
    EXPO_PUBLIC_SUPABASE_URL: process.env.EXPO_PUBLIC_SUPABASE_URL,
    EXPO_PUBLIC_SUPABASE_ANON_KEY: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
  },
  { isDev: __DEV__ || isJest },
);

/** 'mock' | 'supabase' | 'misconfigured' (the app then shows ConfigErrorScreen). */
export const dataSource = resolved.source;

const mock = resolved.source === 'supabase' ? null : createMockBackend(resolveScenario(process.env.EXPO_PUBLIC_MEDIFY_SCENARIO));

function supabaseBackend(): Backend {
  // Loaded only in supabase mode, so mock mode never imports or creates the client.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { createSupabaseBackend } = require('./supabase') as typeof import('./supabase');
  return createSupabaseBackend(resolved);
}

const backend: Backend = mock ?? supabaseBackend();

/** App-wide data access. */
export const repositories = backend.repositories;
export const authRepository = backend.auth;
/** "Forgot password?" (it-16 D1). */
export const passwordResetRepository = backend.passwordReset;
/** Realtime reload signals (a no-op hub in mock mode). */
export const realtime = backend.realtime;
export const sessionHooks = { onSignedOut: backend.onSignedOut, autoRefresh: backend.autoRefresh };
/** Offline mode (it-11): status for the screens, account hooks for auth. */
export const offline = backend.offline;

/** Development-only controls for the mock backend; no-ops for Supabase. */
export const mockControls = {
  loadScenario: (name: ScenarioName): void => mock?.loadScenario(name),
  currentScenario: (): ScenarioName | null => mock?.doses.currentScenario() ?? null,
};

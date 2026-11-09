/**
 * Which backend the app talks to (plan D1). Pure: the caller passes the environment.
 *
 * Only the public anon / publishable key is ever bundled. The service-role key lives only in
 * server/.env and must never appear in an EXPO_PUBLIC_ variable.
 */
export type DataSource =
  | { source: 'mock' }
  | { source: 'supabase'; url: string; anonKey: string }
  | { source: 'misconfigured'; reason: string };

export interface DataSourceEnv {
  EXPO_PUBLIC_DATA_SOURCE?: string;
  EXPO_PUBLIC_SUPABASE_URL?: string;
  EXPO_PUBLIC_SUPABASE_ANON_KEY?: string;
}

export interface ResolveOptions {
  /** Mock data is allowed only in development builds and under Jest. */
  isDev: boolean;
}

function parseHttpUrl(value: string | undefined): string | null {
  const trimmed = value?.trim() ?? '';
  if (trimmed.length === 0) return null;
  try {
    const url = new URL(trimmed);
    return url.protocol === 'http:' || url.protocol === 'https:' ? trimmed.replace(/\/+$/, '') : null;
  } catch {
    return null;
  }
}

function supabaseFrom(env: DataSourceEnv): DataSource {
  const rawUrl = env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '';
  const anonKey = env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '';
  const url = parseHttpUrl(rawUrl);
  if (rawUrl.length === 0 || anonKey.length === 0) {
    return { source: 'misconfigured', reason: 'Supabase URL or anon key is missing.' };
  }
  if (!url) return { source: 'misconfigured', reason: 'Supabase URL is not an http(s) URL.' };
  return { source: 'supabase', url, anonKey };
}

function mockUnlessProduction(isDev: boolean): DataSource {
  return isDev
    ? { source: 'mock' }
    : { source: 'misconfigured', reason: 'Demo data is not available in a release build.' };
}

/**
 * `EXPO_PUBLIC_DATA_SOURCE` = mock | supabase. Anything else is ignored, and the default is
 * supabase when both the URL and the anon key are set, otherwise mock.
 */
export function resolveDataSource(env: DataSourceEnv, { isDev }: ResolveOptions): DataSource {
  const flag = env.EXPO_PUBLIC_DATA_SOURCE?.trim();
  if (flag === 'mock') return mockUnlessProduction(isDev);
  if (flag === 'supabase') return supabaseFrom(env);
  const hasBoth =
    (env.EXPO_PUBLIC_SUPABASE_URL?.trim() ?? '') !== '' &&
    (env.EXPO_PUBLIC_SUPABASE_ANON_KEY?.trim() ?? '') !== '';
  return hasBoth ? supabaseFrom(env) : mockUnlessProduction(isDev);
}

/** The plain-language message for a release build that cannot reach a backend (D1). */
export const CONFIG_ERROR_MESSAGE =
  'Medify cannot connect right now. Please update the app or try again later.';

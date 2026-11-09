import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { DataSource } from './config';
import { sessionStorage } from './session-storage';

/**
 * The one Supabase client (plan D11), created on first use. Only the public anon key is used.
 * Expo provides a URL global, so no URL polyfill is needed (Expo "Using Supabase" guide).
 * Covered by the integration test, not unit tests (excluded from coverage).
 */
let client: SupabaseClient | null = null;

export function getSupabase(source: DataSource): SupabaseClient {
  if (source.source !== 'supabase') {
    throw new Error('The Supabase client is only available when the data source is supabase.');
  }
  if (!client) {
    client = createClient(source.url, source.anonKey, {
      auth: {
        storage: sessionStorage,
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    });
  }
  return client;
}

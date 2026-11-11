import { createClient, type SupabaseClient } from '@supabase/supabase-js';

import type { DataSource } from './config';

/**
 * A second Supabase client used only to enter the password again before a deletion request
 * (it-7 D4). Its session lives in memory under its own storage key, so it never replaces or
 * broadcasts over the main session, and AuthProvider sees no SIGNED_IN event. supabase-js keys
 * its "Multiple GoTrueClient instances" warning, lock and broadcast channel by storageKey, so a
 * distinct key keeps them apart; one instance is reused so the warning never fires.
 * Thin: excluded from unit coverage; tests/integration/account.int.test.ts exercises it.
 */
const REAUTH_STORAGE_KEY = 'medify-reauth';

function memoryStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => {
      items.set(key, value);
    },
    removeItem: (key: string) => {
      items.delete(key);
    },
  };
}

let client: SupabaseClient | null = null;

export function reauthClient(source: DataSource): SupabaseClient {
  if (source.source !== 'supabase') {
    throw new Error('The re-authentication client is only available when the data source is supabase.');
  }
  if (!client) {
    client = createClient(source.url, source.anonKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: REAUTH_STORAGE_KEY,
        storage: memoryStorage(),
      },
    });
  }
  return client;
}

import { getSupabase } from '@/lib/supabase/client';
import type { DataSource } from '@/lib/supabase/config';

import { SupabaseAuthRepository } from '../auth/supabase-auth-repository';
import { systemClock, type Backend } from '../backend';

import { RealtimeHub, type RealtimeClientLike } from './realtime-hub';
import { SupabaseDoseRepository } from './supabase-dose-repository';
import { createDoseGateway, createMedicineGateway } from './supabase-gateway';
import { SupabaseMedicineRepository } from './supabase-medicine-repository';

/**
 * The Supabase backend. Card states come from the server's now(); the client clock only
 * schedules refreshes (plan D10).
 */
export function createSupabaseBackend(source: DataSource): Backend {
  const client = getSupabase(source);
  // supabase-js overloads channel().on(); the hub needs only the postgres_changes form.
  const hub = new RealtimeHub(() => client as unknown as RealtimeClientLike);
  const doses = new SupabaseDoseRepository(createDoseGateway(client), hub);
  const medicines = new SupabaseMedicineRepository(createMedicineGateway(client), hub, systemClock);
  return {
    repositories: { doses, medicines, clock: systemClock },
    auth: new SupabaseAuthRepository(client),
    realtime: hub,
    onSignedOut: () => doses.resetSession(),
    autoRefresh: {
      start: () => void client.auth.startAutoRefresh(),
      stop: () => void client.auth.stopAutoRefresh(),
    },
  };
}

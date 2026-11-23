import { Platform } from 'react-native';

import { getSupabase } from '@/lib/supabase/client';
import type { DataSource } from '@/lib/supabase/config';

import { reauthClient } from '@/lib/supabase/reauth-client';

import { SupabaseAccountRepository } from '../account/supabase-account-repository';
import { SupabaseAdminRepository } from '../admin/supabase-admin-repository';
import { createAdminGateway } from '../admin/supabase-admin-gateway';
import { SupabaseAuthRepository } from '../auth/supabase-auth-repository';
import { SupabasePasswordResetRepository } from '../auth/supabase-password-reset-repository';
import { systemClock, type Backend } from '../backend';
import { createOfflineLayer, type OfflineLayer } from '../offline/create-offline';
import { UNSUPPORTED_OFFLINE } from '../offline/offline-sync';

import { RealtimeHub, type Hub, type RealtimeClientLike } from './realtime-hub';
import { createAsNeededGateway } from './supabase-as-needed-gateway';
import { SupabaseAsNeededRepository } from './supabase-as-needed-repository';
import { createCompanionGateway } from './supabase-companion-gateway';
import { SupabaseCompanionRepository } from './supabase-companion-repository';
import { SupabaseDoseRepository } from './supabase-dose-repository';
import { createDoseGateway, createMedicineGateway } from './supabase-gateway';
import type { DoseGateway } from './gateway';
import { SupabaseMedicineRepository } from './supabase-medicine-repository';
import { SupabaseNoticeRepository } from './supabase-notice-repository';
import { createRecordGateway } from './supabase-record-gateway';
import { SupabaseRecordRepository } from './supabase-record-repository';
import { createSupplyGateway } from './supabase-supply-gateway';
import { SupabaseSupplyRepository } from './supabase-supply-repository';

/**
 * The Supabase backend. Card states come from the server's now(); the client clock only
 * schedules refreshes (plan D10).
 */
export function createSupabaseBackend(source: DataSource): Backend {
  const client = getSupabase(source);
  // supabase-js overloads channel().on(); the hub needs only the postgres_changes form.
  const realtimeClient: RealtimeClientLike = {
    channel: (name) => client.channel(name) as unknown as ReturnType<RealtimeClientLike['channel']>,
    removeChannel: (channel) => client.removeChannel(channel as unknown as Parameters<typeof client.removeChannel>[0]),
    // No argument: realtime-js reads the current session token through supabase-js.
    setAuth: () => client.realtime.setAuth(),
  };
  const hub = new RealtimeHub(() => realtimeClient);
  const offline = Platform.OS === 'web' ? null : phoneOffline(createDoseGateway(client), hub);
  const inner = offline?.inner ?? new SupabaseDoseRepository(createDoseGateway(client), hub);
  const doses = offline?.doses ?? inner;
  const medicines = new SupabaseMedicineRepository(createMedicineGateway(client), hub, systemClock);
  const companionGateway = createCompanionGateway(client);
  const companions = new SupabaseCompanionRepository(companionGateway, hub);
  const notices = new SupabaseNoticeRepository(companionGateway, hub, systemClock);
  const supply = new SupabaseSupplyRepository(createSupplyGateway(client), hub);
  const record = new SupabaseRecordRepository(createRecordGateway(client), hub);
  const asNeeded = new SupabaseAsNeededRepository(createAsNeededGateway(client), hub);
  const account = new SupabaseAccountRepository(client, () => reauthClient(source));
  const admin = new SupabaseAdminRepository(createAdminGateway(client));
  return {
    repositories: { account, admin, asNeeded, doses, medicines, companions, notices, supply, record, clock: systemClock },
    auth: new SupabaseAuthRepository(client),
    passwordReset: new SupabasePasswordResetRepository(() => reauthClient(source)),
    realtime: hub,
    onSignedOut: () => inner.resetSession(),
    autoRefresh: {
      start: () => void client.auth.startAutoRefresh(),
      stop: () => void client.auth.stopAutoRefresh(),
    },
    offline: offline?.sync ?? UNSUPPORTED_OFFLINE,
  };
}

/** Offline mode on the phone only (it-11 D10); the file store is loaded only there. */
function phoneOffline(gateway: DoseGateway, hub: Hub): OfflineLayer {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { fileTextStore } = require('@/lib/offline/file-text-store') as typeof import('@/lib/offline/file-text-store');
  return createOfflineLayer(gateway, hub, { durable: fileTextStore('document'), cache: fileTextStore('cache') });
}

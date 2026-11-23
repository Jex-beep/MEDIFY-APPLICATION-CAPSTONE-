import { startOfDay } from '@/domain/dose-rules';

import { MockAccountRepository } from '../account/mock-account-repository';
import { MockAdminRepository } from '../admin/mock-admin-repository';
import {
  MOCK_ADMIN_PROFILE,
  MOCK_PROFILE,
  MockAuthRepository,
  MockAuthStore,
} from '../auth/mock-auth-repository';
import { MockPasswordResetRepository } from '../auth/mock-password-reset-repository';
import { UNSUPPORTED_OFFLINE } from '../offline/offline-sync';
import { createLocalHub } from '../supabase/realtime-hub';
import type { Backend } from '../backend';

import { buildCompanionScenario } from './companion-scenarios';
import { MockAsNeededRepository } from './mock-as-needed-repository';
import { createScenarioClock } from './mock-clock';
import { MockCompanionRepository } from './mock-companion-repository';
import { MockCompanionStore } from './mock-companion-store';
import { MockDoseRepository } from './mock-dose-repository';
import { MockMedicineRepository } from './mock-medicine-repository';
import { MockNoticeRepository } from './mock-notice-repository';
import { MockRecordRepository } from './mock-record-repository';
import { MockStore } from './mock-store';
import { followDoses, MockSupplyRepository } from './mock-supply-repository';
import { MockSupplyStore } from './mock-supply-store';
import { buildScenario, type ScenarioName } from './scenarios';
import { buildSupplyScenario } from './supply-scenarios';

export interface MockControls {
  doses: MockDoseRepository;
  companionsMock: MockCompanionRepository;
  /** Loads a scenario into every mock store (doses, medicines, companions, supply). */
  loadScenario(name: ScenarioName): void;
}

/** The signed-in mock account for a scenario: `admin` signs in an administrator (it-7 D6). */
function profileFor(name: ScenarioName) {
  return name === 'admin' ? MOCK_ADMIN_PROFILE : MOCK_PROFILE;
}

/** The in-memory backend (iterations 1–7), playing the server. */
export function createMockBackend(initialScenario: ScenarioName): Backend & MockControls {
  const clock = createScenarioClock(new Date());
  const day = startOfDay(new Date());
  // One shared store, so a medicine change reaches Today at once.
  const store = new MockStore(buildScenario(initialScenario, day));
  const companionStore = new MockCompanionStore(buildCompanionScenario(initialScenario, day));
  const supplyStore = new MockSupplyStore(buildSupplyScenario(initialScenario, store.get().medicines, day));
  const hub = createLocalHub();
  const doses = new MockDoseRepository(
    clock,
    store,
    initialScenario,
    () => companionStore.companionActiveSince(),
    () => startOfDay(new Date()),
    followDoses(supplyStore),
  );
  const supply = new MockSupplyRepository(supplyStore, store, hub, clock);
  // As-needed intakes move the same supply ledger as scheduled doses (it-9).
  const asNeeded = new MockAsNeededRepository(clock, store, hub, followDoses(supplyStore));
  const medicines = new MockMedicineRepository(clock, store);
  const companions = new MockCompanionRepository(companionStore, hub, clock);
  const notices = new MockNoticeRepository(companionStore, hub, clock);
  const record = new MockRecordRepository(store, companionStore, clock);
  const authStore = new MockAuthStore(profileFor(initialScenario));
  const account = new MockAccountRepository(authStore, clock);
  const admin = new MockAdminRepository(clock, day);
  // A pairing change re-derives Today's companion lines (D12), so Today reloads too.
  companionStore.subscribe(() => store.replace(store.get()));
  return {
    repositories: { account, admin, asNeeded, doses, medicines, companions, notices, supply, record, clock },
    auth: new MockAuthRepository(authStore),
    passwordReset: new MockPasswordResetRepository(),
    realtime: hub,
    onSignedOut: () => {},
    autoRefresh: { start: () => {}, stop: () => {} },
    offline: UNSUPPORTED_OFFLINE,
    doses,
    companionsMock: companions,
    loadScenario: (name) => {
      companionStore.replace(buildCompanionScenario(name, startOfDay(new Date())));
      doses.loadScenario(name);
      supplyStore.replace(buildSupplyScenario(name, store.get().medicines, startOfDay(new Date())));
      // Only a change of account is announced, so AuthProvider re-reads the profile then.
      const profile = profileFor(name);
      if (authStore.get().id !== profile.id) authStore.replace(profile);
      hub.emit();
    },
  };
}

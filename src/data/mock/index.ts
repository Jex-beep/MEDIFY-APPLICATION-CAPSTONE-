import { startOfDay } from '@/domain/dose-rules';

import { MockAuthRepository } from '../auth/mock-auth-repository';
import { createLocalHub } from '../supabase/realtime-hub';
import type { Backend } from '../backend';

import { buildCompanionScenario } from './companion-scenarios';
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

/** The in-memory backend (iterations 1–6), playing the server. */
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
  const medicines = new MockMedicineRepository(clock, store);
  const companions = new MockCompanionRepository(companionStore, hub, clock);
  const notices = new MockNoticeRepository(companionStore, hub, clock);
  const record = new MockRecordRepository(store, companionStore, clock);
  // A pairing change re-derives Today's companion lines (D12), so Today reloads too.
  companionStore.subscribe(() => store.replace(store.get()));
  return {
    repositories: { doses, medicines, companions, notices, supply, record, clock },
    auth: new MockAuthRepository(),
    realtime: hub,
    onSignedOut: () => {},
    autoRefresh: { start: () => {}, stop: () => {} },
    doses,
    companionsMock: companions,
    loadScenario: (name) => {
      companionStore.replace(buildCompanionScenario(name, startOfDay(new Date())));
      doses.loadScenario(name);
      supplyStore.replace(buildSupplyScenario(name, store.get().medicines, startOfDay(new Date())));
      hub.emit();
    },
  };
}

import { startOfDay } from '@/domain/dose-rules';

import { MockAuthRepository } from '../auth/mock-auth-repository';
import { createLocalHub } from '../supabase/realtime-hub';
import type { Backend } from '../backend';

import { createScenarioClock } from './mock-clock';
import { MockDoseRepository } from './mock-dose-repository';
import { MockMedicineRepository } from './mock-medicine-repository';
import { MockStore } from './mock-store';
import { buildScenario, type ScenarioName } from './scenarios';

/** The in-memory backend (iterations 1–2), playing the server. */
export function createMockBackend(initialScenario: ScenarioName): Backend & {
  doses: MockDoseRepository;
} {
  const clock = createScenarioClock(new Date());
  // One shared store, so a medicine change reaches Today at once.
  const store = new MockStore(buildScenario(initialScenario, startOfDay(new Date())));
  const doses = new MockDoseRepository(clock, store, initialScenario);
  const medicines = new MockMedicineRepository(clock, store);
  return {
    repositories: { doses, medicines, clock },
    auth: new MockAuthRepository(),
    realtime: createLocalHub(),
    onSignedOut: () => {},
    autoRefresh: { start: () => {}, stop: () => {} },
    doses,
  };
}

import { startOfDay } from '@/domain/dose-rules';

import { createScenarioClock } from './mock/mock-clock';
import { MockDoseRepository } from './mock/mock-dose-repository';
import { MockMedicineRepository } from './mock/mock-medicine-repository';
import { MockStore } from './mock/mock-store';
import { buildScenario, isScenarioName, type ScenarioName } from './mock/scenarios';
import type { Repositories } from './repository';

export type { ScenarioName } from './mock/scenarios';
export { isScenarioName } from './mock/scenarios';

const DEFAULT_SCENARIO: ScenarioName = 'morning';

/** Validated scenario name from an untrusted value, falling back to the default. */
export function resolveScenario(value: unknown): ScenarioName {
  return isScenarioName(value) ? value : DEFAULT_SCENARIO;
}

const initialScenario = resolveScenario(process.env.EXPO_PUBLIC_MEDIFY_SCENARIO);
const clock = createScenarioClock(new Date());
// One shared store, so a medicine change reaches Today at once.
const store = new MockStore(buildScenario(initialScenario, startOfDay(new Date())));
const doses = new MockDoseRepository(clock, store, initialScenario);
const medicines = new MockMedicineRepository(clock, store);

/** App-wide data access. Swap the mocks for Supabase implementations later. */
export const repositories: Repositories = { doses, medicines, clock };

/** Development-only controls for the mock backend. */
export const mockControls = {
  loadScenario: (name: ScenarioName): void => doses.loadScenario(name),
  currentScenario: (): ScenarioName | null => doses.currentScenario(),
};

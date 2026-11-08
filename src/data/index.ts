import { createScenarioClock } from './mock/mock-clock';
import { MockDoseRepository } from './mock/mock-dose-repository';
import { isScenarioName, type ScenarioName } from './mock/scenarios';
import type { Repositories } from './repository';

export type { ScenarioName } from './mock/scenarios';
export { isScenarioName } from './mock/scenarios';

const DEFAULT_SCENARIO: ScenarioName = 'morning';

/** Validated scenario name from an untrusted value, falling back to the default. */
export function resolveScenario(value: unknown): ScenarioName {
  return isScenarioName(value) ? value : DEFAULT_SCENARIO;
}

const clock = createScenarioClock(new Date());
const doses = new MockDoseRepository(
  clock,
  resolveScenario(process.env.EXPO_PUBLIC_MEDIFY_SCENARIO),
);

/** App-wide data access. Swap the mock for a Supabase implementation later. */
export const repositories: Repositories = { doses, clock };

/** Development-only controls for the mock backend. */
export const mockControls = {
  loadScenario: (name: ScenarioName): void => doses.loadScenario(name),
  currentScenario: (): ScenarioName | null => doses.currentScenario(),
};

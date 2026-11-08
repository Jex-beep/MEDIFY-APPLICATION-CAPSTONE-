import type {
  DoseEvent,
  DoseEventStatus,
  DoseSchedule,
  MealRelation,
  Medication,
  Priority,
  Profile,
} from '../types';

export type ScenarioName = 'morning' | 'evening' | 'empty';

export const SCENARIO_NAMES: readonly ScenarioName[] = ['morning', 'evening', 'empty'];

export function isScenarioName(value: unknown): value is ScenarioName {
  return typeof value === 'string' && (SCENARIO_NAMES as readonly string[]).includes(value);
}

/** Scenario data with dates resolved against a real day. */
export interface ScenarioData {
  baseTime: Date;
  profile: Profile;
  medications: Medication[];
  schedules: DoseSchedule[];
  events: DoseEvent[];
}

interface EventSpec {
  scheduleId: string;
  status: DoseEventStatus;
  /** "HH:mm" today */
  at: string;
}

interface ScenarioSpec {
  /** "HH:mm" today */
  baseTime: string;
  medications: Medication[];
  schedules: DoseSchedule[];
  events: EventSpec[];
}

const PROFILE: Profile = { id: 'profile-rosa', displayName: 'Rosa' };

function med(
  id: string,
  name: string,
  dosage: string,
  priority: Priority,
  mealRelation: MealRelation,
  form = 'tablet',
): Medication {
  return {
    id,
    accountId: 'account-rosa',
    name,
    dosage,
    form,
    regimenType: 'daily',
    priority,
    mealRelation,
    isAsNeeded: false,
    isActive: true,
  };
}

function at(
  id: string,
  medicationId: string,
  time: string,
  mealRelation?: MealRelation,
): DoseSchedule {
  return { id, medicationId, timing: { kind: 'fixed', time }, mealRelation };
}

// Now 07:20. Counters 8 / 2 / 0 (mockups 148, 171).
const MORNING: ScenarioSpec = {
  baseTime: '07:20',
  medications: [
    med('losartan', 'Losartan', '50 mg', 'high', 'beforeMeal'),
    med('metformin', 'Metformin', '500 mg', 'medium', 'beforeMeal'),
    med('glimepiride', 'Glimepiride', '2 mg', 'high', 'beforeMeal'),
    med('amlodipine', 'Amlodipine', '5 mg', 'medium', 'afterMeal'),
    med('atorvastatin', 'Atorvastatin', '20 mg', 'low', 'afterMeal'),
    med('aspirin', 'Aspirin', '81 mg', 'medium', 'afterMeal'),
    med('calcium', 'Calcium', '500 mg', 'low', 'afterMeal'),
    med('b12', 'Vitamin B12', '500 mcg', 'low', 'afterMeal'),
  ],
  schedules: [
    at('losartan-am', 'losartan', '07:00'),
    at('metformin-am', 'metformin', '07:00'),
    at('glimepiride-am', 'glimepiride', '07:30'),
    at('amlodipine-am', 'amlodipine', '08:30'),
    at('atorvastatin-am', 'atorvastatin', '08:30'),
    at('metformin-noon', 'metformin', '12:00'),
    at('aspirin-pm', 'aspirin', '13:00'),
    at('calcium-pm', 'calcium', '13:00'),
    at('metformin-eve', 'metformin', '19:00', 'afterMeal'),
    at('b12-eve', 'b12', '20:00'),
  ],
  events: [
    { scheduleId: 'losartan-am', status: 'confirmed', at: '06:58' },
    { scheduleId: 'metformin-am', status: 'confirmed', at: '07:05' },
  ],
};

// Now 19:55. Counters 2 / 2 / 1 (mockups 149, 150, 170).
const EVENING: ScenarioSpec = {
  baseTime: '19:55',
  medications: [
    med('vitamin-d', 'Vitamin D', '1000 IU', 'high', 'afterMeal', 'capsule'),
    med('losartan', 'Losartan', '50 mg', 'high', 'none'),
    med('melatonin', 'Melatonin', '3 mg', 'low', 'none'),
    med('metformin', 'Metformin', '500 mg', 'high', 'afterMeal'),
    med('amlodipine', 'Amlodipine', '5 mg', 'medium', 'none'),
  ],
  schedules: [
    at('vitamin-d-am', 'vitamin-d', '07:30'),
    at('losartan-am', 'losartan', '08:00'),
    at('losartan-pm', 'losartan', '14:00'),
    at('melatonin-eve', 'melatonin', '19:30'),
    at('metformin-eve', 'metformin', '20:00'),
    at('amlodipine-eve', 'amlodipine', '21:00'),
  ],
  events: [
    { scheduleId: 'vitamin-d-am', status: 'notConfirmed', at: '07:45' },
    { scheduleId: 'losartan-am', status: 'confirmed', at: '08:04' },
    { scheduleId: 'losartan-pm', status: 'notConfirmed', at: '14:15' },
    { scheduleId: 'losartan-pm', status: 'confirmedLate', at: '16:20' },
    { scheduleId: 'melatonin-eve', status: 'skipped', at: '19:40' },
  ],
};

const EMPTY: ScenarioSpec = { baseTime: '09:00', medications: [], schedules: [], events: [] };

const SPECS: Readonly<Record<ScenarioName, ScenarioSpec>> = {
  morning: MORNING,
  evening: EVENING,
  empty: EMPTY,
};

function onDay(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

/** Resolves a scenario's relative times against `day`. */
export function buildScenario(name: ScenarioName, day: Date): ScenarioData {
  const spec = SPECS[name];
  const events = spec.events.map((e, index): DoseEvent => {
    const schedule = spec.schedules.find((s) => s.id === e.scheduleId);
    if (!schedule || schedule.timing.kind !== 'fixed') {
      throw new Error(`Scenario "${name}" has an event for unknown schedule ${e.scheduleId}`);
    }
    return {
      id: `${name}-evt-${index + 1}`,
      medicationId: schedule.medicationId,
      scheduleId: schedule.id,
      scheduledFor: onDay(day, schedule.timing.time).toISOString(),
      status: e.status,
      recordedAt: onDay(day, e.at).toISOString(),
    };
  });
  return {
    baseTime: onDay(day, spec.baseTime),
    profile: PROFILE,
    medications: spec.medications,
    schedules: spec.schedules,
    events,
  };
}

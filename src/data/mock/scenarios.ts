import { addDays, toDayKey } from '@/lib/dates';

import type {
  DoseEvent,
  DoseEventStatus,
  MealRelation,
  Medicine,
  Priority,
  Profile,
  Regimen,
  TimingSlot,
} from '../types';

import { buildHistoryEvents } from './mock-history';
import type { MockIntake, StoreData } from './mock-store';

export type ScenarioName = 'morning' | 'evening' | 'empty' | 'medicines' | 'companions' | 'record' | 'admin';

export const SCENARIO_NAMES: readonly ScenarioName[] = [
  'morning', 'evening', 'empty', 'medicines', 'companions', 'record', 'admin',
];

export function isScenarioName(value: unknown): value is ScenarioName {
  return typeof value === 'string' && (SCENARIO_NAMES as readonly string[]).includes(value);
}

/** Scenario data with dates resolved against a real day. */
export type ScenarioData = StoreData;

export const ACCOUNT_ID = 'account-rosa';
const PROFILE: Profile = { id: 'profile-rosa', displayName: 'Rosa' };
/** Scenario medicines started long ago, so no activation cutoff applies today. */
const HISTORY_DAYS = 30;

interface EventSpec {
  scheduleId: string;
  status: DoseEventStatus;
  /** "HH:mm" today */
  at: string;
}

interface MedicineSpec {
  id: string;
  name: string;
  dosage: string;
  priority: Priority;
  mealRelation: MealRelation;
  form?: string;
  regimen: (day: Date) => Regimen;
  /** Stop time relative to `day`. */
  stoppedAt?: (day: Date) => Date;
}

interface IntakeSpec {
  medicationId: string;
  /** 0 is today, -1 yesterday. */
  dayOffset: number;
  /** "HH:mm" */
  at: string;
}

interface ScenarioSpec {
  /** "HH:mm" today */
  baseTime: string;
  medicines: MedicineSpec[];
  events: EventSpec[];
  /** As-needed intakes (it-9). */
  intakes?: IntakeSpec[];
}

function onDay(day: Date, hhmm: string): Date {
  const [h, m] = hhmm.split(':').map(Number);
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

function at(id: string, time: string, mealRelation?: MealRelation): TimingSlot {
  return { id, timing: { kind: 'fixed', time }, mealRelation };
}

/** A medicine taken every day at the given times. */
function daily(
  id: string,
  name: string,
  dosage: string,
  priority: Priority,
  mealRelation: MealRelation,
  slots: TimingSlot[],
  form = 'tablet',
): MedicineSpec {
  return { id, name, dosage, priority, mealRelation, form, regimen: () => ({ type: 'daily', slots }) };
}

// Now 07:20. Counters 8 / 2 / 0 (mockups 148, 171).
const MORNING: ScenarioSpec = {
  baseTime: '07:20',
  medicines: [
    daily('losartan', 'Losartan', '50 mg', 'high', 'beforeMeal', [at('losartan-am', '07:00')]),
    daily('metformin', 'Metformin', '500 mg', 'medium', 'beforeMeal', [
      at('metformin-am', '07:00'),
      at('metformin-noon', '12:00'),
      at('metformin-eve', '19:00', 'afterMeal'),
    ]),
    daily('glimepiride', 'Glimepiride', '2 mg', 'high', 'beforeMeal', [at('glimepiride-am', '07:30')]),
    daily('amlodipine', 'Amlodipine', '5 mg', 'medium', 'afterMeal', [at('amlodipine-am', '08:30')]),
    daily('atorvastatin', 'Atorvastatin', '20 mg', 'low', 'afterMeal', [
      at('atorvastatin-am', '08:30'),
    ]),
    daily('aspirin', 'Aspirin', '81 mg', 'medium', 'afterMeal', [at('aspirin-pm', '13:00')]),
    daily('calcium', 'Calcium', '500 mg', 'low', 'afterMeal', [at('calcium-pm', '13:00')]),
    daily('b12', 'Vitamin B12', '500 mcg', 'low', 'afterMeal', [at('b12-eve', '20:00')]),
  ],
  events: [
    { scheduleId: 'losartan-am', status: 'confirmed', at: '06:58' },
    { scheduleId: 'metformin-am', status: 'confirmed', at: '07:05' },
  ],
};

// Now 19:55. Counters 2 / 2 / 1 (mockups 149, 150, 170).
const EVENING: ScenarioSpec = {
  baseTime: '19:55',
  medicines: [
    daily(
      'vitamin-d',
      'Vitamin D',
      '1000 IU',
      'high',
      'afterMeal',
      [at('vitamin-d-am', '07:30')],
      'capsule',
    ),
    daily('losartan', 'Losartan', '50 mg', 'high', 'none', [
      at('losartan-am', '08:00'),
      at('losartan-pm', '14:00'),
    ]),
    daily('melatonin', 'Melatonin', '3 mg', 'low', 'none', [at('melatonin-eve', '19:30')]),
    daily('metformin', 'Metformin', '500 mg', 'high', 'afterMeal', [at('metformin-eve', '20:00')]),
    daily('amlodipine', 'Amlodipine', '5 mg', 'medium', 'none', [at('amlodipine-eve', '21:00')]),
  ],
  events: [
    { scheduleId: 'vitamin-d-am', status: 'notConfirmed', at: '07:45' },
    { scheduleId: 'losartan-am', status: 'confirmed', at: '08:04' },
    { scheduleId: 'losartan-pm', status: 'notConfirmed', at: '14:15' },
    { scheduleId: 'losartan-pm', status: 'confirmedLate', at: '16:20' },
    { scheduleId: 'melatonin-eve', status: 'skipped', at: '19:40' },
  ],
};

const EMPTY: ScenarioSpec = { baseTime: '09:00', medicines: [], events: [] };

const TAPER_STEP_DAYS = 7;

/** Prednisone 40 / 20 / 10 mg, seven days each, started eight days ago. */
function prednisoneSteps(day: Date): Regimen {
  const first = addDays(day, -8);
  const steps = ['40 mg', '20 mg', '10 mg'].map((dosage, i) => ({
    id: `prednisone-step-${i + 1}`,
    dosage,
    startDate: toDayKey(addDays(first, i * TAPER_STEP_DAYS)),
    endDate: toDayKey(addDays(first, i * TAPER_STEP_DAYS + TAPER_STEP_DAYS - 1)),
  }));
  return { type: 'tapering', steps, slots: [at('prednisone-am', '08:00')] };
}

// Now 10:00. Every kind of regimen for the Medicines list (151, 176).
const MEDICINES: ScenarioSpec = {
  baseTime: '10:00',
  medicines: [
    daily('metformin', 'Metformin', '500 mg', 'high', 'beforeMeal', [
      at('metformin-am', '08:00'),
      at('metformin-eve', '21:00'),
    ]),
    daily('amlodipine', 'Amlodipine', '5 mg', 'medium', 'none', [at('amlodipine-am', '09:00')]),
    {
      id: 'prednisone',
      name: 'Prednisone',
      dosage: '20 mg',
      priority: 'medium',
      mealRelation: 'none',
      regimen: prednisoneSteps,
      stoppedAt: (day) => onDay(addDays(day, -1), '18:00'),
    },
    {
      id: 'amoxicillin',
      name: 'Amoxicillin',
      dosage: '500 mg',
      form: 'capsule',
      priority: 'high',
      mealRelation: 'afterMeal',
      regimen: () => ({ type: 'interval', intervalHours: 8, firstDoseTime: '06:00' }),
    },
    {
      id: 'vitamin-d',
      name: 'Vitamin D',
      dosage: '1000 IU',
      form: 'capsule',
      priority: 'low',
      mealRelation: 'none',
      regimen: (day) => ({
        type: 'alternateDay',
        startDate: toDayKey(day),
        slots: [{ id: 'vitamin-d-am', timing: { kind: 'window', window: 'morning' } }],
      }),
    },
    {
      id: 'paracetamol',
      name: 'Paracetamol',
      dosage: '500 mg',
      priority: 'medium',
      mealRelation: 'none',
      regimen: () => ({ type: 'asNeeded' }),
    },
  ],
  events: [{ scheduleId: 'metformin-am', status: 'confirmed', at: '08:03' }],
  // Paracetamol yesterday at 9:10 pm and today at 7:40 am, as in the seed.
  intakes: [
    { medicationId: 'paracetamol', dayOffset: -1, at: '21:10' },
    { medicationId: 'paracetamol', dayOffset: 0, at: '07:40' },
  ],
};

const SPECS: Readonly<Record<ScenarioName, ScenarioSpec>> = {
  morning: MORNING,
  evening: EVENING,
  empty: EMPTY,
  medicines: MEDICINES,
  // Rosa's evening at 20:20; the companion fixtures are in companion-scenarios.ts (it-4 D15).
  companions: { ...EVENING, baseTime: '20:20' },
  // The medicines day at 10:00 plus four weeks of history for Record (it-6 D5).
  record: MEDICINES,
  // An administrator is signed in (it-7 D6): no health data of their own.
  admin: EMPTY,
};

function buildMedicine(spec: MedicineSpec, day: Date): Medicine {
  const since = addDays(day, -HISTORY_DAYS).toISOString();
  return {
    id: spec.id,
    accountId: ACCOUNT_ID,
    name: spec.name,
    dosage: spec.dosage,
    form: spec.form ?? 'tablet',
    mealRelation: spec.mealRelation,
    createdAt: since,
    stoppedAt: spec.stoppedAt ? spec.stoppedAt(day).toISOString() : null,
    versions: [
      { id: `${spec.id}-v1`, effectiveFrom: since, priority: spec.priority, regimen: spec.regimen(day) },
    ],
  };
}

function slotOf(medicines: readonly Medicine[], scheduleId: string) {
  for (const med of medicines) {
    const { regimen } = med.versions[0];
    const slot = 'slots' in regimen ? regimen.slots.find((s) => s.id === scheduleId) : undefined;
    if (slot) return { medicine: med, slot };
  }
  return undefined;
}

/** Resolves a scenario's relative times against `day`. */
export function buildScenario(name: ScenarioName, day: Date): ScenarioData {
  const spec = SPECS[name];
  const medicines = spec.medicines.map((m) => buildMedicine(m, day));
  const events = spec.events.map((e, index): DoseEvent => {
    const found = slotOf(medicines, e.scheduleId);
    if (!found || found.slot.timing.kind !== 'fixed') {
      throw new Error(`Scenario "${name}" has an event for unknown schedule ${e.scheduleId}`);
    }
    return {
      id: `${name}-evt-${index + 1}`,
      medicationId: found.medicine.id,
      scheduleId: e.scheduleId,
      scheduledFor: onDay(day, found.slot.timing.time).toISOString(),
      status: e.status,
      recordedAt: onDay(day, e.at).toISOString(),
    };
  });
  const history = name === 'record' ? buildHistoryEvents(medicines, day) : [];
  const intakes = (spec.intakes ?? []).map((i, index): MockIntake => ({
    id: `${name}-intake-${index + 1}`,
    medicationId: i.medicationId,
    takenAt: onDay(addDays(day, i.dayOffset), i.at).toISOString(),
    dosage: medicines.find((m) => m.id === i.medicationId)?.dosage ?? '',
    withdrawnAt: null,
  }));
  return { baseTime: onDay(day, spec.baseTime), profile: PROFILE, medicines, events: [...history, ...events], intakes };
}

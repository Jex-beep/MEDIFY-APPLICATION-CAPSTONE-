import { addDays } from '@/lib/dates';

import type { Notice, Pairing } from '../companion-types';

import { EMPTY_COMPANIONS, type CompanionStoreData } from './mock-companion-store';
import type { ScenarioName } from './scenarios';

/** The mock user's own number (mock Rosa) and companion Miguel's. */
export const MOCK_OWN_PHONE = '+639175550134';
export const MOCK_MIGUEL_PHONE = '+639170000002';

export const MIGUEL_PAIRING_ID = 'pairing-miguel';
export const ELENA_REQUEST_ID = 'pairing-elena-request';
export const ELENA_PAIRING_ID = 'pairing-elena';
export const OUTGOING_REQUEST_ID = 'pairing-request-0011';

function at(day: Date, h: number, m = 0): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m);
}

function pairing(over: Partial<Pairing> & Pick<Pairing, 'id' | 'role' | 'status'>): Pairing {
  return {
    counterpartName: null,
    invitedPhone: null,
    invitedAt: new Date(0),
    respondedAt: null,
    pausedAt: null,
    activeSince: null,
    isCounterpartActive: true,
    ...over,
  };
}

/** Miguel, active for 30 days: the it-1/2 "Your companion was told" lines still appear. */
function miguel(day: Date): Pairing {
  const since = addDays(day, -30);
  return pairing({
    id: MIGUEL_PAIRING_ID,
    role: 'primary',
    status: 'active',
    counterpartName: 'Miguel',
    invitedAt: since,
    respondedAt: since,
    activeSince: since,
  });
}

function companionsScenario(day: Date): CompanionStoreData {
  const fixed = (time: string) => ({ kind: 'fixed', time }) as const;
  const notices: Notice[] = [
    {
      id: 'notice-elena-1',
      kind: 'doseNotConfirmed',
      createdAt: at(day, 20, 15),
      readAt: null,
      pairingId: ELENA_PAIRING_ID,
      primaryName: 'Elena',
      medicationName: 'Metformin',
      dosage: '500 mg',
      scheduledAt: at(day, 20),
      timing: fixed('20:00'),
      stage: 1,
      isUnverified: false,
    },
    {
      id: 'notice-elena-0',
      kind: 'doseConfirmedLate',
      createdAt: at(addDays(day, -1), 21, 10),
      readAt: at(addDays(day, -1), 21, 30),
      pairingId: ELENA_PAIRING_ID,
      primaryName: 'Elena',
      medicationName: 'Amlodipine',
      dosage: '5 mg',
      scheduledAt: at(addDays(day, -1), 20),
      timing: fixed('20:00'),
      confirmedAt: at(addDays(day, -1), 21, 10),
    },
    {
      // FR-06 (it-7 D7): a former companion's account was erased; there is no pairing left.
      id: 'notice-paolo-deleted',
      kind: 'companionDeleted',
      createdAt: at(addDays(day, -3), 9),
      readAt: at(addDays(day, -3), 9, 30),
      pairingId: null,
      companionName: 'Paolo',
    },
  ];
  const daily = (id: string, time: string) => ({ type: 'daily' as const, slots: [{ id, timing: fixed(time) }] });
  return {
    pairings: [
      miguel(day),
      pairing({ id: ELENA_REQUEST_ID, role: 'invitee', status: 'invited', counterpartName: 'Elena', invitedAt: at(day, 9) }),
      pairing({ id: OUTGOING_REQUEST_ID, role: 'primary', status: 'invited', invitedPhone: '+639170000011', invitedAt: at(day, 8) }),
      pairing({
        id: ELENA_PAIRING_ID,
        role: 'companion',
        status: 'active',
        counterpartName: 'Elena',
        invitedAt: addDays(day, -60),
        respondedAt: addDays(day, -60),
        activeSince: addDays(day, -60),
      }),
    ],
    people: {
      [ELENA_PAIRING_ID]: {
        name: 'Elena',
        medicines: [
          { id: 'e-amlodipine', name: 'Amlodipine', dosage: '5 mg', form: 'tablet', priority: 'medium', regimen: daily('e-aml-pm', '21:00') },
          {
            id: 'e-metformin',
            name: 'Metformin',
            dosage: '500 mg',
            form: 'tablet',
            priority: 'high',
            regimen: { type: 'daily', slots: [{ id: 'e-met-am', timing: fixed('08:00') }, { id: 'e-met-pm', timing: fixed('20:00') }] },
          },
        ],
        doses: [
          { id: 'e-met-am', medicationName: 'Metformin', dosage: '500 mg', scheduledAt: at(day, 8), timing: fixed('08:00'), state: 'taken', at: at(day, 8, 4) },
          { id: 'e-met-pm', medicationName: 'Metformin', dosage: '500 mg', scheduledAt: at(day, 20), timing: fixed('20:00'), state: 'notConfirmed', at: null },
          { id: 'e-aml-pm', medicationName: 'Amlodipine', dosage: '5 mg', scheduledAt: at(day, 21), timing: fixed('21:00'), state: 'notYetOpen', at: at(day, 20) },
        ],
      },
    },
    notices,
    invitesSent: 0,
  };
}

/** Companion data for a scenario, with dates resolved against `day` (D15). */
export function buildCompanionScenario(name: ScenarioName, day: Date): CompanionStoreData {
  if (name === 'empty' || name === 'admin') return EMPTY_COMPANIONS;
  if (name === 'companions') return companionsScenario(day);
  return { ...EMPTY_COMPANIONS, pairings: [miguel(day)] };
}

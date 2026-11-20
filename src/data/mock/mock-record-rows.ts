import { periodOf } from '@/domain/dose-rules';
import { toDayKey } from '@/lib/dates';

import type { HistoryRow } from '../record-types';
import type { Medicine } from '../types';

import type { MockIntake } from './mock-store';

const pad = (n: number) => String(n).padStart(2, '0');
/** "HH:mm" on the device clock (the mock's owner-local time). */
export const hhmm = (d: Date) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;

/** An as-needed intake as a History row (it-9 D6): no due time, outcome `asNeeded`. */
export function intakeRow(intake: MockIntake, medicine: Medicine): HistoryRow {
  const takenAt = new Date(intake.takenAt);
  const day = toDayKey(takenAt);
  const time = hhmm(takenAt);
  return {
    id: intake.id,
    medicationId: medicine.id,
    medicationName: medicine.name,
    dosage: intake.dosage,
    form: medicine.form,
    day,
    localTime: time,
    window: null,
    period: periodOf(takenAt),
    outcome: 'asNeeded',
    confirmedDay: day,
    confirmedTime: time,
    skippedTime: null,
    withdrawnTime: null,
  };
}

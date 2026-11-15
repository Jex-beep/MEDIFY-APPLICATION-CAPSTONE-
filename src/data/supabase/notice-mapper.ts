import type { Notice, SuspensionReason } from '../companion-types';
import type { DoseTiming } from '../types';

import { timingFor } from './dose-row-mapper';
import { bool, date, isRow, nullableStr, str, type Row } from './row-guards';

const REASONS: Readonly<Record<string, SuspensionReason>> = {
  deactivated: 'deactivated',
  deletion_requested: 'deletionRequested',
  admin_deactivated: 'adminDeactivated',
};

interface DoseFacts {
  primaryName: string;
  medicationName: string;
  dosage: string;
  scheduledAt: Date;
  timing: DoseTiming;
}

function doseFacts(payload: Row): DoseFacts | null {
  const primaryName = str(payload, 'primary_name');
  const medicationName = str(payload, 'medication_name');
  const dosage = str(payload, 'dosage');
  const scheduledAt = date(payload, 'scheduled_for');
  if (!primaryName || !medicationName || !dosage || !scheduledAt) return null;
  const timing = timingFor(payload, scheduledAt);
  return timing ? { primaryName, medicationName, dosage, scheduledAt, timing } : null;
}

type Base = { id: string; createdAt: Date; readAt: Date | null; pairingId: string | null };

function fromPayload(kind: unknown, payload: Row, base: Base): Notice | null {
  switch (kind) {
    case 'dose_not_confirmed': {
      const facts = doseFacts(payload);
      const stage = payload.stage === 1 || payload.stage === 2 ? payload.stage : undefined;
      const isUnverified = bool(payload, 'unverified');
      if (!facts || !stage || isUnverified === undefined) return null;
      return { ...base, ...facts, kind: 'doseNotConfirmed', stage, isUnverified };
    }
    case 'dose_confirmed_late': {
      const facts = doseFacts(payload);
      const confirmedAt = date(payload, 'confirmed_at');
      if (!facts || !confirmedAt) return null;
      // it-11 D5: recorded on the phone first; only then is the arrival time worth telling.
      const receivedAt = payload.recorded_offline === true ? date(payload, 'received_at') : undefined;
      return { ...base, ...facts, kind: 'doseConfirmedLate', confirmedAt, ...(receivedAt ? { receivedOfflineAt: receivedAt } : {}) };
    }
    case 'primary_suspended': {
      const primaryName = str(payload, 'primary_name');
      const reason = typeof payload.reason === 'string' ? REASONS[payload.reason] : undefined;
      return primaryName && reason ? { ...base, kind: 'primarySuspended', primaryName, reason } : null;
    }
    case 'primary_resumed': {
      const primaryName = str(payload, 'primary_name');
      return primaryName ? { ...base, kind: 'primaryResumed', primaryName } : null;
    }
    case 'primary_deleted': {
      const primaryName = str(payload, 'primary_name');
      return primaryName ? { ...base, kind: 'primaryDeleted', primaryName } : null;
    }
    case 'companion_deleted': {
      const companionName = str(payload, 'companion_name');
      return companionName ? { ...base, kind: 'companionDeleted', companionName } : null;
    }
    case 'companion_suspended':
    case 'companion_resumed':
    case 'companion_left': {
      const companionName = str(payload, 'companion_name');
      if (!companionName) return null;
      const camel =
        kind === 'companion_left' ? 'companionLeft' : kind === 'companion_suspended' ? 'companionSuspended' : 'companionResumed';
      return { ...base, kind: camel, companionName };
    }
    default:
      return null;
  }
}

/**
 * A notices row. Never null: a notice that cannot be read becomes `unreadable` and is still
 * shown, because silently dropping an alert is the unsafe failure (it-4 D13).
 */
export function noticeFromRow(value: unknown, fallbackId: string, now: Date): Notice {
  const row: Row = isRow(value) ? value : {};
  const id = str(row, 'id') ?? fallbackId;
  const createdAt = date(row, 'created_at') ?? now;
  const readRaw = row.read_at;
  const readAt = typeof readRaw === 'string' ? (date(row, 'read_at') ?? null) : null;
  const pairingId = nullableStr(row, 'pairing_id') ?? null;
  const parsed = isRow(row.payload) ? fromPayload(row.kind, row.payload, { id, createdAt, readAt, pairingId }) : null;
  return parsed ?? { id, kind: 'unreadable', createdAt, readAt, pairingId: null };
}

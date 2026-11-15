import type { DoseTiming, Priority, Regimen } from './types';

/** Companions (iteration 4, plan D13). */
export type PairingRole = 'primary' | 'companion' | 'invitee';
export type PairingStatus = 'invited' | 'active' | 'paused' | 'declined' | 'expired';

export interface Pairing {
  id: string;
  role: PairingRole;
  status: PairingStatus;
  /** Never set for the primary user's own request: a number is never resolved to a name. */
  counterpartName: string | null;
  /** E.164; only on the primary user's own request. Always shown masked. */
  invitedPhone: string | null;
  invitedAt: Date;
  respondedAt: Date | null;
  pausedAt: Date | null;
  activeSince: Date | null;
  isCounterpartActive: boolean;
}

export interface CompanionOverview {
  myCompanion: Pairing | null;
  myRequest: Pairing | null;
  incoming: Pairing[];
  lookingOutFor: Pairing[];
}

export interface CompanionMedicine {
  id: string;
  name: string;
  dosage: string;
  form: string;
  priority: Priority;
  regimen: Regimen;
}

export type CompanionDoseState = 'taken' | 'takenLate' | 'skipped' | 'notConfirmed' | 'notYetOpen' | 'due';

export interface CompanionDose {
  id: string;
  medicationName: string;
  dosage: string;
  scheduledAt: Date;
  timing: DoseTiming;
  state: CompanionDoseState;
  /** Confirmed, skipped or opening time, depending on the state. */
  at: Date | null;
}

export interface PersonView {
  pairingId: string;
  name: string;
  medicines: CompanionMedicine[];
  doses: CompanionDose[];
}

interface NoticeBase {
  id: string;
  createdAt: Date;
  readAt: Date | null;
  pairingId: string | null;
}

interface DoseFacts {
  primaryName: string;
  medicationName: string;
  dosage: string;
  scheduledAt: Date;
  timing: DoseTiming;
}

export type SuspensionReason = 'deactivated' | 'deletionRequested' | 'adminDeactivated';

export type Notice =
  | (NoticeBase & DoseFacts & { kind: 'doseNotConfirmed'; stage: 1 | 2; isUnverified: boolean })
  | (NoticeBase &
      DoseFacts & {
        kind: 'doseConfirmedLate';
        confirmedAt: Date;
        /**
         * Set when the confirmation was made on the phone while offline and reached Medify
         * later (it-11 D5): when it reached Medify.
         */
        receivedOfflineAt?: Date;
      })
  | (NoticeBase & { kind: 'primarySuspended'; primaryName: string; reason: SuspensionReason })
  | (NoticeBase & { kind: 'primaryResumed'; primaryName: string })
  /** FR-06 (it-7 D7): the account was erased. Written with no pairing (C49). */
  | (NoticeBase & { kind: 'primaryDeleted'; primaryName: string })
  | (NoticeBase & { kind: 'companionDeleted'; companionName: string })
  | (NoticeBase & {
      kind: 'companionSuspended' | 'companionResumed' | 'companionLeft';
      companionName: string;
    })
  /** A notice the app could not read. It is shown, never dropped: a hidden alert is unsafe. */
  | { id: string; kind: 'unreadable'; createdAt: Date; readAt: Date | null; pairingId: null };

export type CompanionErrorCode =
  | 'INVALID_PHONE'
  | 'OWN_NUMBER'
  | 'ALREADY_COMPANION'
  | 'RATE_LIMITED'
  | 'NOT_FOUND'
  | 'ACCOUNT_INACTIVE'
  | 'NETWORK'
  | 'SIGNED_OUT'
  | 'DONE_NOT_REFRESHED';

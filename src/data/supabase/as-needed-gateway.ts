import type { GatewayResult } from './gateway';

export interface RecordAsNeededArgs {
  medicationId: string;
  /** The intake's id: the same id sent again never records twice. */
  requestId: string;
  acknowledgeRecent: boolean;
}

/** The port between the as-needed repository and supabase-js (it-9 D5). Plain JSON or an error. */
export interface AsNeededGateway {
  /** as_needed_today: { recent_minutes, medicines: [...] } for intakes in [fromIso, toIso). */
  fetchToday(fromIso: string, toIso: string): Promise<GatewayResult>;
  /** record_as_needed_dose: { id, medication_id, taken_at, undo_until, replayed }. */
  record(args: RecordAsNeededArgs): Promise<GatewayResult>;
  /** withdraw_as_needed_dose: { id, withdrawn_at }. */
  withdraw(intakeId: string): Promise<GatewayResult>;
  /** The caller's own intake row { id, withdrawn_at }, or null. */
  fetchIntake(intakeId: string): Promise<GatewayResult>;
}

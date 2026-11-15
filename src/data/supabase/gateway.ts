/**
 * The narrow port between the repositories and supabase-js (plan D10). Every method returns
 * plain JSON or an error, so the repositories can be unit-tested against fakes.
 */
export type DbError =
  | { kind: 'db'; code: string; message: string; details?: string; hint?: string }
  | { kind: 'network' }
  | { kind: 'auth' };

export type GatewayResult = { data: unknown } | { error: DbError };

export function isGatewayError(result: GatewayResult): result is { error: DbError } {
  return 'error' in result;
}

export interface DoseGateway {
  /**
   * v_day_doses rows in [fromIso, toIso), by scheduled_for. Every row is a scheduled dose,
   * including today's remaining doses of a medicine that becomes as-needed tomorrow (it-9 D8).
   */
  fetchDay(fromIso: string, toIso: string): Promise<GatewayResult>;
  /** One v_day_doses row, or null. */
  fetchDose(id: string): Promise<GatewayResult>;
  confirm(id: string, late: boolean): Promise<GatewayResult>;
  skip(id: string): Promise<GatewayResult>;
  withdraw(id: string): Promise<GatewayResult>;
  /** Insert-only top-up of the caller's doses to the horizon (C7). */
  topUp(): Promise<GatewayResult>;
  /** The caller's profile row: { id, display_name }. */
  fetchProfile(): Promise<GatewayResult>;
  /** Sync heartbeat (it-4 D9): tells the server this account's app is up to date. */
  recordSync(): Promise<GatewayResult>;
  /**
   * record_dose_action (it-11 D2): a confirm or skip queued on the phone, idempotent by
   * `requestId`. Answers `auth` without calling the server when the session's user is not
   * `ownerId`, so one account's queue is never sent under another.
   */
  recordAction(input: DoseActionInput): Promise<GatewayResult>;
}

export interface DoseActionInput {
  requestId: string;
  doseId: string;
  action: 'confirm' | 'skip';
  ownerId: string;
  /** ISO, the phone's clock at the tap. */
  actedAt: string;
  /** ISO, the phone's clock now. */
  sentAt: string;
}

export interface MedicineGateway {
  /** medications with embedded schedule_entries, regimen_steps, medication_regimen_versions. */
  listMedicines(): Promise<GatewayResult>;
  /** One such row, or null. */
  getMedicine(id: string): Promise<GatewayResult>;
  /** save_medicine: { medication_id, changes_start_tomorrow, next_dose_at }. */
  saveMedicine(payload: unknown): Promise<GatewayResult>;
  /** preview_medicine_change: { changes_start_tomorrow }. */
  previewChange(id: string, payload: unknown): Promise<GatewayResult>;
  stop(id: string): Promise<GatewayResult>;
  start(id: string): Promise<GatewayResult>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Ids are validated before any call, so a bad id never reaches the server. */
export function isUuid(value: string): boolean {
  return UUID.test(value);
}

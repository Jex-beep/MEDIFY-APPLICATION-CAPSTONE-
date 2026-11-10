import type { GatewayResult } from './gateway';

/** The port between the supply repository and supabase-js (it-5 D9). Plain JSON or an error. */
export interface SupplyGateway {
  /** v_supply rows for the caller's current (not stopped) medicines, by name. */
  list(): Promise<GatewayResult>;
  /** One v_supply row, or null. */
  item(medicationId: string): Promise<GatewayResult>;
  /** record_refill: the inventory row. */
  refill(medicationId: string, units: number): Promise<GatewayResult>;
  /** set_supply_threshold: the inventory row. */
  setThreshold(medicationId: string, days: number): Promise<GatewayResult>;
}

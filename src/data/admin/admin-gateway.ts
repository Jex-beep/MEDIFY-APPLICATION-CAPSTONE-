import type { GatewayResult } from '../supabase/gateway';

/** admin_list_accounts' arguments, exactly as the RPC takes them. */
export interface AdminListArgs {
  p_search: string | null;
  p_state: 'active' | 'deactivated' | 'deletion_requested' | 'admin_deactivated' | null;
  p_registered_from: string | null;
  p_limit: number;
  p_offset: number;
}

export interface AdminAuditArgs {
  p_from: string;
  p_to: string;
  p_admin_id: string | null;
  p_action: 'deactivate_account' | 'reactivate_account' | null;
  p_limit: number;
  p_offset: number;
}

/** The port between the admin repository and supabase-js. Plain JSON or an error. */
export interface AdminGateway {
  listAccounts(args: AdminListArgs): Promise<GatewayResult>;
  setAccountState(accountId: string, action: 'deactivate' | 'reactivate'): Promise<GatewayResult>;
  auditLog(args: AdminAuditArgs): Promise<GatewayResult>;
}

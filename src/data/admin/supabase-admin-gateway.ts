import type { SupabaseClient } from '@supabase/supabase-js';

import { runRequest } from '../supabase/supabase-gateway';

import type { AdminGateway } from './admin-gateway';

/**
 * supabase-js implementation of the admin port. Thin: no rules, only calls. Excluded from unit
 * coverage; tests/integration/account.int.test.ts exercises every call against the stack.
 */
export function createAdminGateway(client: SupabaseClient): AdminGateway {
  return {
    listAccounts: (args) => runRequest(client.rpc('admin_list_accounts', { ...args })),
    setAccountState: (accountId, action) =>
      runRequest(client.rpc('admin_set_account_state', { p_account: accountId, p_action: action })),
    auditLog: (args) => runRequest(client.rpc('admin_audit_log', { ...args })),
  };
}

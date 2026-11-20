import { createClient } from '@supabase/supabase-js'

/**
 * The database calls for the weekly missed-dose report (FR-39i, it-14 D2, D3).
 *
 * Every decision (whose week is due in their own time zone, whether a dose is still undecided,
 * the count) is made in the database functions; these only pass the run time, which the
 * database clamps, and return the answer.
 */
export function createReportRepository(env) {
  const client = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  async function call(fn, args) {
    const { data, error } = await client.rpc(fn, args)
    if (error) throw error
    return data
  }

  return {
    /** Active accounts whose last week is due (from 08:00 Monday local) and not compiled. */
    async findDueMissedReports(now, limit = 100) {
      const data = await call('find_due_missed_reports', { p_now: now.toISOString(), p_limit: limit })
      return Array.isArray(data) ? data : []
    },

    /**
     * Compiles one account's report. Returns { compiled: false, reason } or
     * { compiled: true, report_id, week_start, week_end, missed_count }.
     */
    async compileMissedReport(ownerId, now) {
      return call('compile_missed_report', { p_owner: ownerId, p_now: now.toISOString() })
    },
  }
}

import { createClient } from '@supabase/supabase-js'

/**
 * The database call for the de-identified study extract (it-16 D5, D6; paper p. 122). The
 * database function fixes the columns and checks every number and code; this passes the codes
 * list through and checks only the shape of the answer.
 */
export function createExtractRepository(env) {
  const client = createClient(env.supabaseUrl, env.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  })

  return {
    /** `entries`: [{ phone, code }]. Returns { unmatched: [code], rows: [row] }. */
    async studyExtract(entries) {
      const { data, error } = await client.rpc('study_extract', { p_codes: entries })
      if (error) throw error
      if (!data || !Array.isArray(data.unmatched) || !Array.isArray(data.rows)) {
        throw new Error('The database gave an unexpected answer to study_extract.')
      }
      return { unmatched: data.unmatched, rows: data.rows }
    },
  }
}

/**
 * services/stats.service.js
 *
 * Aggregated counts for the academic resource platform.
 *
 * This calls a Postgres function (RPC) rather than doing multiple
 * client-side queries, keeping the round-trip count to 1.
 *
 * CREATE OR REPLACE FUNCTION get_vault_stats()
 * RETURNS json LANGUAGE sql STABLE AS $$
 *   SELECT json_build_object(
 *     'materials', (SELECT count(*) FROM resources),
 *     'semesters', (SELECT count(*) FROM semesters),
 *     'courses',   (SELECT count(*) FROM courses)
 *   );
 * $$;
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { serviceCall, notConfigured } from './core/apiClient.js';

const SERVICE = 'stats.service';

/**
 * Fetch aggregated vault stats via a Postgres RPC.
 *
 * @returns {Promise<ServiceResponse>}
 *   data: {
 *     materials: number,
 *     semesters: number,
 *     courses: number,
 *   } | null
 */
export async function getVaultStats() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getVaultStats`, null);

  return serviceCall(
    () => client.rpc('get_vault_stats'),
    `${SERVICE}.getVaultStats`
  );
}

/**
 * Fetch the total resource count for a specific course.
 *
 * @param {string} courseId
 * @returns {Promise<ServiceResponse>} data: number
 */
export async function getCourseResourceCount(courseId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getCourseResourceCount`, 0);

  return serviceCall(
    () => client
      .from('resources')
      .select('id', { count: 'exact', head: true })
      .eq('course_id', courseId),
    `${SERVICE}.getCourseResourceCount`
  );
}

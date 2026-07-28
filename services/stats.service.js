/**
 * services/stats.service.js
 *
 * Aggregated counts for the academic resource platform.
 *
 * This calls a Postgres function (RPC) rather than doing multiple
 * client-side queries, keeping the round-trip count to 1.
 *
 * Milestone 3.3 (§2.5 / §8 — stats preparation): get_vault_stats() is
 * now a real, shipped migration — 010_vault_stats_rpc.sql — rewritten
 * to count `subjects` (the table migration 003 introduced) rather
 * than the `courses` table this file's own header comment had
 * sketched calling, which nothing has queried since. See that
 * migration's header for the full RPC body and the SECURITY DEFINER
 * reasoning.
 *
 * CREATE OR REPLACE FUNCTION get_vault_stats() ...
 *   returns json: {
 *     total_resources, subjects, semesters, users, archives,
 *     by_category: [{ slug, name, resource_count }, ...]
 *   }
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { fail, serviceCall, notConfigured } from './core/apiClient.js';

const SERVICE = 'stats.service';

/**
 * Fetch aggregated vault stats via a Postgres RPC.
 *
 * @returns {Promise<ServiceResponse>}
 *   data: {
 *     total_resources: number,
 *     subjects: number,
 *     semesters: number,
 *     users: number,
 *     archives: number,
 *     by_category: { slug: string, name: string, resource_count: number }[],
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
 * Total resource count for a specific subject — Milestone 3.3 rename
 * of the pre-3.3 getCourseResourceCount(courseId) (no `courses` table
 * has existed since migration 003; confirmed unused by any current
 * caller). Duplicated (rather than imported) from
 * search.service.js#getSubjectResourceCount() — same reasoning
 * search.service.js/VaultPage.js already use elsewhere in this
 * codebase for small, single-query helpers: this file has no other
 * dependency on search.service.js and picking up one now, for a
 * one-line query, isn't worth the coupling.
 *
 * @param {string} subjectId
 * @returns {Promise<ServiceResponse>} data: number
 */
export async function getSubjectResourceCount(subjectId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSubjectResourceCount`, 0);

  if (!subjectId) return fail('subjectId is required.');

  return serviceCall(
    () => client
      .from('resources')
      .select('id', { count: 'exact', head: true })
      .eq('subject_id', subjectId)
      .eq('is_active', true),
    `${SERVICE}.getSubjectResourceCount`
  );
}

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
 *
 * 019_academic_resources_members_only.sql adds a second, narrower RPC
 * for the same "one round trip" reason: get_vault_stats() is
 * is_admin()-gated (it always has been — see 010's own header), so it
 * can't be the public homepage's source for its "Resources" stat and
 * semester counts. get_public_resource_counts_v2() is deliberately NOT
 * admin-gated and returns counts only, never resource rows.
 *
 * CREATE OR REPLACE FUNCTION get_public_resource_counts_v2() ...
 *   returns json: {
 *     total_resources,
 *     by_semester: [{ semester_number, semester_label, resource_count }, ...]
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
 * Fetch public, aggregate-only resource counts via a Postgres RPC —
 * the homepage's (index.html) source for its "Resources" stat card
 * and its per-semester counts on the semester grid. Unlike
 * getVaultStats() above, this is callable with no session at all: the
 * underlying function is SECURITY DEFINER but not is_admin()-gated
 * (see 019_academic_resources_members_only.sql), so it keeps working
 * for anonymous and unclaimed visitors even though
 * resources_select_members (same migration) now hides the real
 * resources rows from them.
 *
 * @returns {Promise<ServiceResponse>}
 *   data: {
 *     total_resources: number,
 *     by_semester: { semester_number: number, semester_label: string, resource_count: number }[],
 *   } | null
 */
export async function getPublicResourceCounts() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getPublicResourceCounts`, null);

  return serviceCall(
    () => client.rpc('get_public_resource_counts_v2'),
    `${SERVICE}.getPublicResourceCounts`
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

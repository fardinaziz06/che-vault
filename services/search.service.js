/**
 * services/search.service.js
 * ─────────────────────────────────────────────────────────────────
 * Full-text search for student-facing academic resources.
 *
 * Milestone 3.3 (§7 — search preparation): rebuilt against the real
 * schema. Previously selected `file_url, course_id, created_at` —
 * none of which exist — against a `fts` column that was documented
 * but never migrated. Both are fixed: this now queries
 * resources_with_context (storage_path/subject_id/upload_date, plus
 * pre-joined category/subject/semester/year names — see
 * 005_resource_architecture.sql's own view comment) and the real
 * generated `fts` column shipped by 009_search_fts.sql.
 *
 * MATCHING SUBJECT/CATEGORY NAMES, NOT JUST TITLE/DESCRIPTION
 * ─────────────────────────────────────────────────────────────────
 * 009_search_fts.sql's `fts` column can only cover columns on the
 * `resources` row itself (title/description/file_name) — Postgres
 * generated columns can't reach into joined tables. So a search for
 * "fluid mechanics" that should surface a resource whose *subject*
 * (not title) is Fluid Mechanics runs as two queries against
 * resources_with_context — one FTS match on `fts`, one ILIKE match on
 * the view's joined `subject_name`/`category_name` — merged and
 * de-duplicated by id here. Two queries rather than one combined
 * PostgREST `.or()` filter string is a deliberate simplicity/
 * robustness choice: folding a `websearch_to_tsquery` expression and
 * an ILIKE pattern into one hand-built `.or()` string means carefully
 * escaping commas/dots/the query text itself inside that string —
 * two independent, ordinary queries have none of that fragility, at
 * the cost of one extra small round-trip. Revisit only if this
 * dataset grows large enough for that extra round-trip to matter.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured } from './core/apiClient.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'search.service';
const MIN_QUERY_LENGTH = 2;
const DEFAULT_LIMIT = 30;
const VIEW = 'resources_with_context';

/**
 * Applies the shared category/subject/archive/active filters to a
 * resources_with_context query — the same filter shape
 * resource.service.js#getResources() accepts, so SearchPage.js's
 * toolbar (Category/Subject/File Type) can pass its state straight
 * through to a search call without translation.
 */
function _applyFilters(query, { categoryId, categorySlug, folderId, subjectId, isArchive = false, activeOnly = true } = {}) {
  let q = query;
  if (activeOnly) q = q.eq('is_active', true);
  if (categoryId) q = q.eq('category_id', categoryId);
  if (categorySlug) q = q.eq('category_slug', categorySlug);
  if (folderId) q = q.eq('folder_id', folderId);
  if (subjectId) q = q.eq('subject_id', subjectId);
  if (typeof isArchive === 'boolean') q = q.eq('is_archive', isArchive);
  return q;
}

/**
 * Search academic resources — the friendlier, "always returns
 * something renderable" wrapper. Prefer searchResources() directly
 * when a caller wants to distinguish "no results" from "search
 * failed" (e.g. to show an error state instead of an empty one).
 *
 * @param {string} query - raw user input
 * @param {{ limit?: number }} [options]
 * @returns {Promise<ServiceResponse>} data: { resources: Resource[] }
 */
export async function search(query, { limit = DEFAULT_LIMIT } = {}) {
  const result = await searchResources(query, { limit });
  return ok({ resources: result.success ? (result.data ?? []) : [] });
}

/**
 * Full-text + subject/category-name search against the real schema.
 * Matches resources whose title/description/file_name contain the
 * query (via the generated `fts` column) OR whose subject/category
 * name does — see this file's header for why that's two merged
 * queries rather than one. A query shorter than MIN_QUERY_LENGTH (or
 * blank) returns an empty result rather than the whole library —
 * browsing-without-searching is resource.service.js#getResources()'s
 * job, not this function's.
 *
 * @param {string} query
 * @param {{
 *   limit?: number,
 *   categoryId?: string, categorySlug?: string, subjectId?: string,
 *   isArchive?: boolean, activeOnly?: boolean, // active search defaults to non-Archive
 * }} [options]
 * @returns {Promise<ServiceResponse>} data: Resource[]
 */
export async function searchResources(query, options = {}) {
  const { limit = DEFAULT_LIMIT, ...filters } = options;

  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.searchResources`);

  const trimmed = (query ?? '').trim();
  if (trimmed.length < MIN_QUERY_LENGTH) return ok([]);

  logger.info(`[${SERVICE}.searchResources] query="${trimmed}"`);

  const ftsQueryBuilder = _applyFilters(client.from(VIEW).select('*'), filters)
    .textSearch('fts', trimmed, { type: 'websearch', config: 'english' })
    .limit(limit);

  const likePattern = `%${trimmed}%`;
  const nameQueryBuilder = _applyFilters(client.from(VIEW).select('*'), filters)
    .or(`subject_name.ilike.${likePattern},category_name.ilike.${likePattern},folder_name.ilike.${likePattern}`)
    .limit(limit);

  const [ftsResult, nameResult] = await Promise.all([
    serviceCall(() => ftsQueryBuilder, `${SERVICE}.searchResources[fts]`),
    serviceCall(() => nameQueryBuilder, `${SERVICE}.searchResources[names]`),
  ]);

  if (!ftsResult.success && !nameResult.success) {
    return fail(ftsResult.error || nameResult.error || 'Search failed.');
  }

  const merged = new Map();
  [...(ftsResult.data ?? []), ...(nameResult.data ?? [])].forEach((row) => merged.set(row.id, row));

  return ok(Array.from(merged.values()).slice(0, limit));
}

/**
 * Total resource count for a specific subject — Milestone 3.3 rename
 * of the pre-3.3 getCourseResourceCount(courseId) (no `courses` table
 * has existed since migration 003; confirmed unused by any current
 * caller, so renamed rather than kept as a dead, permanently-broken
 * alias).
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

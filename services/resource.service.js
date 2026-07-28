/**
 * services/resource.service.js
 * ─────────────────────────────────────────────────────────────────
 * Resource + category service — individual academic files, and the
 * six fixed categories they're filed under.
 *
 * Milestone 3.3 (§10 #1 — the highest-priority fix in that planning
 * report): this file previously targeted a pre-005 schema
 * (`course_id`, `file_url`, a `courses` table) that
 * 005_resource_architecture.sql superseded. It has been rebuilt from
 * scratch against the real shape:
 *
 *   resources.category_id  -> categories.id   (RESTRICT — see deleteResource)
 *   resources.subject_id   -> subjects.id     (CASCADE)
 *   resources.storage_path -> Supabase Storage (services/storage.service.js)
 *   resources.is_archive / resources.archive_year  -> a flag, not a category
 *   resources.is_active    -> soft-delete
 *
 * OWNERSHIP BOUNDARY WITH storage.service.js
 * ───────────────────────────────────────────
 * storage.service.js owns the file bytes and the narrow
 * storage-tracking columns on a resource
 * (storage_path/file_name/file_type/file_size/is_archive/
 * archive_year — see its own syncResourceRecord()). This file owns
 * everything else: title, description, category_id, subject_id,
 * uploaded_by, is_active, and the resources <-> categories reads.
 * createResource() below is the one place both halves meet — see its
 * own doc comment for the two-step upload sequence.
 *
 * CATEGORIES
 * ──────────
 * Fixed, code-owned-adjacent, DB-seeded set of six (005's own
 * Section 6 seed data, renamed 'Lab' -> 'Lab Reports' by
 * 008_config_consolidation.sql). No create/update/delete — there is
 * deliberately no RLS write policy on `categories` at all (see
 * database/README.md), so this file only ever reads it. Archive is
 * intentionally NOT a seventh category here, or anywhere in this
 * service — it's the is_archive flag above. See the architecture
 * plan §2.2/§6 for the full reasoning, and
 * models/resource.model.js for the small, code-owned icon/accent
 * metadata that decorates each category slug for display (a
 * resources_with_context row plus that metadata is everything the
 * dashboard/category-card UI needs).
 *
 * NAMING
 * ──────
 * Mirrors academic.service.js's <verb><Entity>[By<Discriminator>]
 * convention:
 *   getCategories()                    — all 6, ordered
 *   getCategoryBySlug(slug)             — single category
 *   getResources(filters)               — flexible, filtered list (the
 *                                          workhorse every other read
 *                                          below delegates to)
 *   getResourcesBySubject(subjectId)    — convenience wrapper
 *   getResourcesByCategory(categoryId)  — convenience wrapper
 *   getResourceCounts()                 — per-category + archive counts,
 *                                          for the dashboard/hub cards
 *   getResourceById(id)                 — single resource, with context
 *   getRecentUploads(limit)             — newest first
 *   createResource(payload)             — insert (metadata only — see
 *                                          doc comment)
 *   updateResource(id, updates)         — patch metadata fields
 *   deleteResource(id)                  — metadata-only delete (DB row)
 *   deleteResourceCompletely(id)        — storage file + DB row, in the
 *                                          safe order (§10 risk #4)
 *   deleteResourcesForSubject(subjectId)— bulk storage cleanup before a
 *                                          subject's cascade delete
 *                                          (§10 risk #3)
 *
 * All reads go through the resources_with_context view (005's
 * Section 7) so a resource always comes back with its category name/
 * slug and subject/semester/year context pre-joined — no N+1 lookups
 * from a list page. Writes target the base `resources` table
 * directly (views aren't targets for INSERT/UPDATE/DELETE here — see
 * that view's own "read-only convenience view" comment).
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured } from './core/apiClient.js';
import { deleteResourceFile } from './storage.service.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'resource.service';

/**
 * Fields that can be safely written when creating/updating a resource.
 * Deliberately excludes storage_path/file_name/file_type/file_size/
 * is_archive/archive_year — those are storage.service.js's
 * syncResourceRecord()'s domain, not this file's (see header).
 * @type {string[]}
 */
const RESOURCE_WRITABLE_FIELDS = [
  'title',
  'description',
  'category_id',
  'subject_id',
  'uploaded_by',
  'is_active',
];

/** Fields createResource() additionally accepts on insert only (storage.service.js owns these after that). */
const RESOURCE_CREATE_ONLY_FIELDS = ['storage_path', 'file_name', 'file_type', 'file_size', 'is_archive', 'archive_year'];

const VIEW = 'resources_with_context';

/**
 * Strip unknown keys from an object, keeping only those in the allowlist.
 * @param {Record<string, unknown>} obj
 * @param {string[]} allowlist
 * @returns {Record<string, unknown>}
 */
function _pick(obj, allowlist) {
  return allowlist.reduce((acc, key) => {
    if (Object.prototype.hasOwnProperty.call(obj, key)) acc[key] = obj[key];
    return acc;
  }, {});
}

// ═══════════════════════════════════════════════════════════════════
// CATEGORIES
// ═══════════════════════════════════════════════════════════════════

/**
 * Fetch all six categories, ordered by display_order.
 *
 * @returns {Promise<ServiceResponse>}  data: Category[]
 *
 * @example
 * const { success, data } = await getCategories();
 * // data -> [{ id, name: 'Books', slug: 'books', display_order: 1, ... }, ...]
 */
export async function getCategories() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getCategories`);

  return serviceCall(
    () => client
      .from('categories')
      .select('*')
      .order('display_order', { ascending: true }),
    `${SERVICE}.getCategories`
  );
}

/**
 * Fetch a single category by its slug (the stable code key — see
 * categories.slug's own column comment in 005_resource_architecture.sql).
 *
 * @param {string} slug e.g. 'books', 'lab', 'ct_questions'
 * @returns {Promise<ServiceResponse>}  data: Category | null
 */
export async function getCategoryBySlug(slug) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getCategoryBySlug`, null);

  if (!slug) return fail('slug is required.');

  return serviceCall(
    () => client
      .from('categories')
      .select('*')
      .eq('slug', slug)
      .single(),
    `${SERVICE}.getCategoryBySlug`
  );
}

// ═══════════════════════════════════════════════════════════════════
// RESOURCES — reads
// ═══════════════════════════════════════════════════════════════════

/**
 * Flexible, filtered resource list — the workhorse every other read
 * below is a thin convenience wrapper around. Queries
 * resources_with_context, so every row already carries category_name/
 * category_slug/subject_name/subject_code/semester_label/
 * academic_year_label alongside the resource's own columns.
 *
 * @param {{
 *   categoryId?: string,
 *   categorySlug?: string,
 *   subjectId?: string,
 *   isArchive?: boolean,
 *   activeOnly?: boolean,   // default true — hides soft-deleted resources
 *   limit?: number,
 *   orderBy?: 'newest'|'oldest'|'title',
 * }} [filters]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getResources({
  categoryId,
  categorySlug,
  subjectId,
  isArchive,
  activeOnly = true,
  limit,
  orderBy = 'newest',
} = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getResources`);

  let query = client.from(VIEW).select('*');

  if (activeOnly) query = query.eq('is_active', true);
  if (categoryId) query = query.eq('category_id', categoryId);
  if (categorySlug) query = query.eq('category_slug', categorySlug);
  if (subjectId) query = query.eq('subject_id', subjectId);
  if (typeof isArchive === 'boolean') query = query.eq('is_archive', isArchive);

  switch (orderBy) {
    case 'oldest':
      query = query.order('upload_date', { ascending: true });
      break;
    case 'title':
      query = query.order('title', { ascending: true });
      break;
    case 'newest':
    default:
      query = query.order('upload_date', { ascending: false });
      break;
  }

  if (limit) query = query.limit(limit);

  return serviceCall(() => query, `${SERVICE}.getResources`);
}

/**
 * @param {string} subjectId
 * @param {{ isArchive?: boolean, activeOnly?: boolean, orderBy?: string }} [options]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getResourcesBySubject(subjectId, options = {}) {
  if (!subjectId) return fail('subjectId is required.');
  return getResources({ ...options, subjectId });
}

/**
 * @param {string} categoryId
 * @param {{ subjectId?: string, activeOnly?: boolean, orderBy?: string }} [options]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getResourcesByCategory(categoryId, options = {}) {
  if (!categoryId) return fail('categoryId is required.');
  return getResources({ ...options, categoryId });
}

/**
 * Per-category resource counts, plus a total archive count — exactly
 * what the dashboard/category-card hub (Admin Resource Manager and
 * the student Vault alike, §5) needs to show "N resources" on each
 * card without fetching every resource's full row just to count them.
 *
 * One lightweight query (three scalar columns, active resources only)
 * rather than seven separate `count: 'exact', head: true` round-trips
 * — cheap enough at this dataset's scale to just reduce client-side,
 * and simpler than either alternative (a dedicated SQL view, or N
 * queries).
 *
 * Root-cause fix (category overview / category detail count
 * mismatch): `byCategory` must use the exact same definition of
 * "active resource" as getResources()'s `isArchive: false` path —
 * is_active = true AND is_archive = false — which is what
 * getResourcesByCategory() already filters by
 * (AdminResourcesPage.js#buildCategoryPanel's Sprint 1 Phase 1 fix,
 * see that call site). This function's own tally previously counted
 * every row returned by the query above (active, archived or not)
 * into `byCategory`, so a category whose resources had all been
 * archived still showed a non-zero card count on this hub, even
 * though its detail view — which already excluded is_archive rows —
 * correctly showed none. Scoping the `byCategory` increment below to
 * non-archived rows only closes that gap so both views agree.
 * `archive` is the one deliberate exception to that same-definition
 * rule: it's a single total spanning every category (what the
 * Archive virtual-category card shows, and what the Archive view's
 * own `getResources({ isArchive: true })` call returns), not a
 * per-category "is this active" count, so it stays exactly as
 * before — inclusive of every archived row.
 *
 * @returns {Promise<ServiceResponse>}
 *   data: { byCategory: Record<categoryId, number>, archive: number, total: number }
 *   byCategory counts active, non-archived resources only, matching
 *   what that category's detail view shows.
 */
export async function getResourceCounts() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getResourceCounts`, null);

  const result = await serviceCall(
    () => client
      .from('resources')
      .select('category_id, is_archive')
      .eq('is_active', true),
    `${SERVICE}.getResourceCounts`
  );

  if (!result.success) return result;

  const rows = result.data ?? [];
  const byCategory = {};
  let archive = 0;

  rows.forEach((row) => {
    // Only non-archived rows count toward a category's card count —
    // see this function's own doc comment above for why.
    if (!row.is_archive) {
      byCategory[row.category_id] = (byCategory[row.category_id] ?? 0) + 1;
    }
    if (row.is_archive) archive += 1;
  });

  return ok({ byCategory, archive, total: rows.length });
}

/**
 * Fetch a single resource by its UUID, with full context.
 *
 * @param {string} resourceId
 * @returns {Promise<ServiceResponse>}  data: Resource | null
 */
export async function getResourceById(resourceId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getResourceById`, null);

  if (!resourceId) return fail('resourceId is required.');

  return serviceCall(
    () => client
      .from(VIEW)
      .select('*')
      .eq('id', resourceId)
      .single(),
    `${SERVICE}.getResourceById`
  );
}

/**
 * Most recently uploaded resources, newest first.
 *
 * @param {number} [limit=10]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getRecentUploads(limit = 10) {
  return getResources({ orderBy: 'newest', limit, activeOnly: true });
}

// ═══════════════════════════════════════════════════════════════════
// RESOURCES — writes
// ═══════════════════════════════════════════════════════════════════

/**
 * Create a resource row — Admin only (RLS: resources_insert_admin).
 *
 * Two-step upload sequence (architecture plan §4 step 4-5): the
 * caller uploads the file first via
 * storage.service.js#uploadResourceFile() (which resolves the
 * subject's path and does the actual Storage write), then calls this
 * with the resolved storage_path/file_name/file_type/file_size
 * alongside the resource's own metadata. If this insert fails after
 * the upload succeeded, the caller is left with an orphaned storage
 * object and no DB row — see deleteResourceCompletely() below for the
 * safe cleanup order if a caller wants to unwind that.
 *
 * Required: category_id, subject_id, title, storage_path, file_name,
 * file_type, file_size.
 *
 * @param {{
 *   category_id: string, subject_id: string, title: string,
 *   storage_path: string, file_name: string, file_type: string, file_size: number,
 *   description?: string, uploaded_by?: string,
 *   is_archive?: boolean, archive_year?: number, is_active?: boolean,
 * }} payload
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function createResource(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createResource`, null);

  const required = ['category_id', 'subject_id', 'title', 'storage_path', 'file_name', 'file_type', 'file_size'];
  for (const f of required) {
    if (payload?.[f] === undefined || payload?.[f] === null || payload?.[f] === '') {
      return fail(`Missing required field: ${f}.`);
    }
  }

  const safe = _pick(payload, [...RESOURCE_WRITABLE_FIELDS, ...RESOURCE_CREATE_ONLY_FIELDS]);

  return serviceCall(
    () => client.from('resources').insert(safe).select().single(),
    `${SERVICE}.createResource`
  );
}

/**
 * Update a resource's metadata — Admin only (RLS: resources_update_admin).
 * Storage-tracking columns are rejected here by omission — use
 * storage.service.js's replace/archive/restore flows for those.
 *
 * @param {string} resourceId
 * @param {{ title?: string, description?: string, category_id?: string, subject_id?: string, is_active?: boolean }} updates
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function updateResource(resourceId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateResource`, null);

  if (!resourceId) return fail('resourceId is required.');

  const safe = _pick(updates, RESOURCE_WRITABLE_FIELDS);
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  return serviceCall(
    () => client
      .from('resources')
      .update(safe)
      .eq('id', resourceId)
      .select()
      .single(),
    `${SERVICE}.updateResource`
  );
}

/**
 * Delete a resource's DB row only — Admin only (RLS:
 * resources_delete_admin). Does NOT touch the storage object; prefer
 * deleteResourceCompletely() unless a caller has already deleted (or
 * intentionally wants to keep) the underlying file.
 *
 * @param {string} resourceId
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteResource(resourceId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteResource`, null);

  if (!resourceId) return fail('resourceId is required.');

  return serviceCall(
    () => client.from('resources').delete().eq('id', resourceId),
    `${SERVICE}.deleteResource`
  );
}

/**
 * Delete a resource completely: the storage object first, then the
 * DB row — architecture plan §10 risk #4's recommended order. If the
 * storage delete fails, the DB row is deliberately left in place
 * (fails loudly, nothing silently vanishes from the library while its
 * file lingers unreferenced); if the storage delete succeeds but the
 * DB delete then fails, the result is a dangling row pointing at a
 * missing file — a visible 404 on open, not a silent orphaned blob —
 * which is the strictly safer of the two failure modes.
 *
 * @param {string} resourceId
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteResourceCompletely(resourceId) {
  if (!resourceId) return fail('resourceId is required.');

  const { success, data: resource, error } = await getResourceById(resourceId);
  if (!success) return fail(error ?? 'Resource not found.');

  const storageResult = await deleteResourceFile(resource.storage_path);
  if (!storageResult.success) {
    logger.warn(`[${SERVICE}.deleteResourceCompletely] Storage delete failed for "${resource.storage_path}" — DB row left in place.`, storageResult.error);
    return fail(storageResult.error ?? 'Could not delete the stored file; resource was not deleted.');
  }

  return deleteResource(resourceId);
}

/**
 * Bulk storage cleanup for every resource under a subject — meant to
 * be called immediately before academic.service.js#deleteSubject(),
 * whose FK cascade (ON DELETE CASCADE on resources.subject_id) will
 * remove the DB rows automatically but has no way to reach into
 * Storage itself (architecture plan §10 risk #3). Best-effort: a
 * failed individual file delete is logged and counted, not thrown —
 * one bad object shouldn't block cleaning up the rest, and the
 * subject deletion this precedes is happening either way.
 *
 * @param {string} subjectId
 * @returns {Promise<ServiceResponse>} data: { deleted: number, failed: number, total: number }
 */
export async function deleteResourcesForSubject(subjectId) {
  if (!subjectId) return fail('subjectId is required.');

  const { success, data: resources, error } = await getResources({ subjectId, activeOnly: false });
  if (!success) return fail(error ?? 'Could not list the subject\'s resources.');

  let deleted = 0;
  let failed = 0;

  for (const resource of resources) {
    // eslint-disable-next-line no-await-in-loop -- intentionally sequential; small per-subject counts, and Storage delete order doesn't matter here
    const result = await deleteResourceFile(resource.storage_path);
    if (result.success) {
      deleted += 1;
    } else {
      failed += 1;
      logger.warn(`[${SERVICE}.deleteResourcesForSubject] Could not delete storage object "${resource.storage_path}":`, result.error);
    }
  }

  logger.info(`[${SERVICE}.deleteResourcesForSubject] subject=${subjectId}: ${deleted} storage object(s) deleted, ${failed} failed, out of ${resources.length}.`);

  return ok({ deleted, failed, total: resources.length });
}

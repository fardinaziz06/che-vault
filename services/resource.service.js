/**
 * services/resource.service.js
 * ─────────────────────────────────────────────────────────────────
 * Resource + category service — individual academic files and the
 * active Vault taxonomy. Resource navigation is folder-first; subjects
 * remain optional metadata on each resource.
 *
 * Milestone 3.3 (§10 #1 — the highest-priority fix in that planning
 * report): this file previously targeted a pre-005 schema
 * (`course_id`, `file_url`, a `courses` table) that
 * 005_resource_architecture.sql superseded. It has been rebuilt from
 * scratch against the real shape:
 *
 *   resources.category_id  -> categories.id   (RESTRICT — see deleteResource)
 *   resources.subject_id   -> subjects.id     (SET NULL)
 *   resources.folder_id    -> resource_folders.id (optional; NULL is valid for folderless active resources and archived resources)
 *   resources.storage_path -> Supabase Storage (services/storage.service.js)
 *   resources.is_archive / resources.archive_year  -> active/archive state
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
 * The current database-backed active taxonomy is eight categories: Books,
 * Class Notes, Lab, CT Questions, Semester Questions, Provided Copies,
 * Assignment & Others, and Suggested Videos. Archive remains synthetic
 * display data because it is a batch snapshot system rather than a normal
 * category row. Categories are read-only from this service; their display
 * icon/accent metadata lives in models/resource.model.js.
 *
 * NAMING
 * ──────
 * Mirrors academic.service.js's <verb><Entity>[By<Discriminator>]
 * convention:
 *   getCategories()                    — all 8 active categories, ordered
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
 *                                          safe order used by the current
 *                                          resource deletion flow
 *
 * All reads go through the current resources_with_context view, so an
 * active resource comes back with its category, folder, optional subject,
 * semester, and year context pre-joined — no N+1 lookups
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
  'folder_id',
  'academic_year_id',
  'semester_id',
  'lab_section_id',
  'subject_id',
  'uploaded_by',
  'is_active',
  // FEATURE 2 (Optional External URL, 022_folder_nav_external_url_hod.sql):
  // writable on both create and update, so the same field lets an
  // admin add, change, or clear (null) a resource's link.
  'external_url',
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
 * Fetch all eight active categories, ordered by display_order.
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
 *   folderId?: string,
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
  folderId,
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
  if (folderId) query = query.eq('folder_id', folderId);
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
 * `archive` is a deliberate exception: after migration 026 it counts
 * historical archive snapshots from `archive_resources`, because the live
 * resource row is no longer the canonical record for the Archive view.
 * A compatibility fallback uses archived live rows only while 026 has not
 * reached an environment yet.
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

  rows.forEach((row) => {
    // Only non-archived rows count toward the category's card count —
    // see this function's own doc comment above for why.
    if (!row.is_archive) {
      byCategory[row.category_id] = (byCategory[row.category_id] ?? 0) + 1;
    }
  });

  // Migration 026 makes archive_resources the canonical historical index.
  // Keep a compatibility fallback so the frontend remains functional while
  // an environment is transitioning from the pre-026 schema.
  let archive = rows.filter((row) => row.is_archive).length;
  const archiveCountResult = await serviceCall(
    () => client.from('archive_resources').select('id'),
    `${SERVICE}.getResourceCounts.archiveSnapshots`
  );

  if (archiveCountResult.success) {
    archive = (archiveCountResult.data ?? []).length;
  } else if (archiveCountResult.code !== '42P01' && !/archive_resources/i.test(archiveCountResult.error ?? '')) {
    return fail(archiveCountResult.error ?? 'Could not read archive snapshot count.');
  }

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
 * Required: category_id, academic_year_id, semester_id, title; folder_id is optional. At least one of
 * (storage_path + file_name + file_type + file_size) or external_url
 * — FEATURE 2 (Optional External URL): a resource may be file-based,
 * URL-based, or both (022_folder_nav_external_url_hod.sql's
 * resources_has_content constraint is the same rule enforced again at
 * the DB layer).
 *
 * @param {{
 *   category_id: string, folder_id: string, subject_id?: string | null, title: string,
 *   storage_path?: string, file_name?: string, file_type?: string, file_size?: number,
 *   external_url?: string,
 *   description?: string, uploaded_by?: string,
 *   is_archive?: boolean, archive_year?: number, is_active?: boolean,
 * }} payload
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function createResource(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createResource`, null);

  const required = ['category_id', 'academic_year_id', 'semester_id', 'title'];
  for (const f of required) {
    if (payload?.[f] === undefined || payload?.[f] === null || payload?.[f] === '') {
      return fail(`Missing required field: ${f}.`);
    }
  }

  // FEATURE 2: a resource needs a file, a URL, or both — never
  // neither. storage_path is the definitive "has a file" signal
  // (always set alongside file_name/file_type/file_size by
  // storage.service.js#uploadResourceFile()), matching exactly what
  // resources_has_content checks at the DB layer.
  if (!payload?.storage_path && !payload?.external_url) {
    return fail('Provide a file or an external URL.');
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
 * @param {{ title?: string, description?: string, category_id?: string, folder_id?: string, subject_id?: string|null, is_active?: boolean, external_url?: string|null }} updates
 *   Pass `external_url: null` to remove a link. Rejected by the DB
 *   (resources_has_content) if that would leave the resource with
 *   neither a file nor a URL — see 022_folder_nav_external_url_hod.sql.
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

  // Archive placement is now tied to the canonical resource row with ON DELETE CASCADE.
  // Deleting a resource therefore removes any Archive placement automatically.
  // URL-only resources have no Storage object. Archive placement cascades with
  // the canonical resource, so there is never a second file to preserve.
  if (resource.storage_path) {
    const storageResult = await deleteResourceFile(resource.storage_path);
    if (!storageResult.success) {
      logger.warn(`[${SERVICE}.deleteResourceCompletely] Storage delete failed for "${resource.storage_path}" — DB row left in place.`, storageResult.error);
      return fail(storageResult.error ?? 'Could not delete the stored file; resource was not deleted.');
    }
  }

  const deleteResult = await deleteResource(resourceId);
  if (!deleteResult.success) return deleteResult;

  // The canonical FK should cascade archive placement removal. This direct
  // cleanup is intentionally idempotent and protects older databases where
  // the FK has not yet been tightened.
  const client = await getSupabaseClient();
  if (client) {
    const archiveCleanup = await serviceCall(
      () => client.from('archive_resources').delete().eq('source_resource_id', resourceId),
      `${SERVICE}.deleteResourceCompletely.archiveCleanup`
    );
    if (!archiveCleanup.success) {
      logger.warn(`[${SERVICE}.deleteResourceCompletely] Resource deleted but Archive placement cleanup failed: ${archiveCleanup.error || 'unknown error'}`);
    }
  }

  return deleteResult;
}

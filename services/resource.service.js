/**
 * services/resource.service.js
 * ─────────────────────────────────────────────────────────────────
 * Full CRUD service for the `resources` table.
 *
 * A "resource" is any academic file (PDF, DOCX, PPTX, ZIP) uploaded
 * to the vault and linked to a course.
 *
 * Expected table schema (create in Supabase Dashboard / via SQL):
 *
 *   CREATE TABLE resources (
 *     id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *     course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
 *     title        TEXT NOT NULL,
 *     description  TEXT,
 *     file_path    TEXT NOT NULL,         -- storage path inside the bucket
 *     file_url     TEXT NOT NULL,         -- public or signed CDN URL
 *     file_type    TEXT NOT NULL,         -- 'pdf' | 'docx' | 'pptx' | 'zip'
 *     file_size    BIGINT,                -- bytes
 *     uploaded_by  UUID REFERENCES auth.users(id),
 *     created_at   TIMESTAMPTZ DEFAULT now(),
 *     updated_at   TIMESTAMPTZ DEFAULT now()
 *   );
 *
 * Row-Level Security (apply in Supabase):
 *   • SELECT: public (anon + authenticated)
 *   • INSERT / UPDATE / DELETE: authenticated admins only
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured, paginationRange } from './core/apiClient.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'resource.service';
const TABLE   = 'resources';

// ─── READ ──────────────────────────────────────────────────────────

/**
 * Fetch all resources for a given course, ordered by title.
 *
 * @param {string} courseId
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getResourcesByCourse(courseId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getResourcesByCourse`);

  return serviceCall(
    () => client
      .from(TABLE)
      .select('*')
      .eq('course_id', courseId)
      .order('title', { ascending: true }),
    `${SERVICE}.getResourcesByCourse`
  );
}

/**
 * Fetch a single resource by its ID.
 *
 * @param {string} resourceId
 * @returns {Promise<ServiceResponse>}  data: Resource | null
 */
export async function getResourceById(resourceId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getResourceById`, null);

  return serviceCall(
    () => client
      .from(TABLE)
      .select('*')
      .eq('id', resourceId)
      .single(),
    `${SERVICE}.getResourceById`
  );
}

/**
 * Fetch recently uploaded resources across all courses.
 *
 * @param {number} [limit=6]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getRecentUploads(limit = 6) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getRecentUploads`);

  return serviceCall(
    () => client
      .from(TABLE)
      .select('*, courses(name, semester_id)')
      .order('created_at', { ascending: false })
      .limit(limit),
    `${SERVICE}.getRecentUploads`
  );
}

/**
 * Paginated fetch of all resources — used by Admin Dashboard.
 *
 * @param {{ page?: number, pageSize?: number }} [options]
 * @returns {Promise<ServiceResponse>}  data: Resource[]
 */
export async function getAllResources({ page = 1, pageSize = 20 } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAllResources`);

  const { from, to } = paginationRange(page, pageSize);

  return serviceCall(
    () => client
      .from(TABLE)
      .select('*, courses(name, semester_id)', { count: 'exact' })
      .order('created_at', { ascending: false })
      .range(from, to),
    `${SERVICE}.getAllResources`
  );
}

// ─── CREATE ────────────────────────────────────────────────────────

/**
 * Insert a new resource row.
 * storageService.uploadResourceFile() should be called first to
 * obtain file_path and file_url.
 *
 * @param {{
 *   course_id:   string,
 *   title:       string,
 *   description?: string,
 *   file_path:   string,
 *   file_url:    string,
 *   file_type:   'pdf'|'docx'|'pptx'|'zip',
 *   file_size?:  number,
 *   uploaded_by: string,
 * }} payload
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function createResource(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createResource`, null);

  // Basic guard — these are the non-nullable columns.
  const required = ['course_id', 'title', 'file_path', 'file_url', 'file_type'];
  for (const field of required) {
    if (!payload[field]) return fail(`Missing required field: ${field}.`);
  }

  logger.info(`[${SERVICE}.createResource] Inserting resource: "${payload.title}"`);

  return serviceCall(
    () => client
      .from(TABLE)
      .insert(payload)
      .select()
      .single(),
    `${SERVICE}.createResource`
  );
}

// ─── UPDATE ────────────────────────────────────────────────────────

/**
 * Update mutable fields of an existing resource.
 * Immutable fields (course_id, file_path, file_url, file_type,
 * uploaded_by, created_at) cannot be changed here.
 *
 * @param {string} resourceId
 * @param {{ title?: string, description?: string }} updates
 * @returns {Promise<ServiceResponse>}  data: Resource
 */
export async function updateResource(resourceId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateResource`, null);

  if (!resourceId) return fail('resourceId is required.');

  // Whitelist mutable fields.
  const allowed = ['title', 'description'];
  const safe = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) safe[key] = updates[key];
  }

  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  safe.updated_at = new Date().toISOString();

  logger.info(`[${SERVICE}.updateResource] Updating id=${resourceId}`);

  return serviceCall(
    () => client
      .from(TABLE)
      .update(safe)
      .eq('id', resourceId)
      .select()
      .single(),
    `${SERVICE}.updateResource`
  );
}

// ─── DELETE ────────────────────────────────────────────────────────

/**
 * Delete a resource row by ID.
 * The caller is responsible for also deleting the file from
 * Supabase Storage (storageService.deleteFile).
 *
 * @param {string} resourceId
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteResource(resourceId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteResource`, null);

  if (!resourceId) return fail('resourceId is required.');

  logger.info(`[${SERVICE}.deleteResource] Deleting id=${resourceId}`);

  return serviceCall(
    () => client
      .from(TABLE)
      .delete()
      .eq('id', resourceId),
    `${SERVICE}.deleteResource`
  );
}

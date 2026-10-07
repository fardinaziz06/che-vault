/**
 * services/vault.service.js
 * ─────────────────────────────────────────────────────────────────
 * Vault service — legacy semester/course helpers + featured books.
 *
 * ⚠️  DEPRECATION NOTICE (Milestone 3.3)
 * ────────────────────────────────────────
 * The `semesters` and `courses` functions in this file are superseded
 * by the new three-tier hierarchy in academic.service.js:
 *
 *   academic_years → semesters → subjects
 *
 * For any new code, import from academic.service.js instead:
 *
 *   import {
 *     getAcademicYears,
 *     getSemestersByYear,
 *     getSubjectsBySemester,
 *     createSubject, updateSubject, deleteSubject, reorderSubjects,
 *   } from './academic.service.js';
 *
 * The functions below are kept intact so no existing code breaks.
 * getFeaturedBooks() is NOT deprecated — it stays here as a vault/books
 * concern, not an academic-structure concern.
 * ─────────────────────────────────────────────────────────────────
 *
 * This service (legacy) manages the flat hierarchy:
 *   semesters → courses
 * Individual resources (files) are handled by resource.service.js.
 *
 * Expected table schemas:
 *
 *   CREATE TABLE semesters (
 *     id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *     number      SMALLINT NOT NULL UNIQUE,  -- 1-8
 *     label       TEXT NOT NULL,             -- 'Semester 1'
 *     description TEXT,
 *     created_at  TIMESTAMPTZ DEFAULT now()
 *   );
 *
 *   CREATE TABLE courses (
 *     id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 *     semester_id UUID NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
 *     code        TEXT NOT NULL,   -- 'CHE 101'
 *     name        TEXT NOT NULL,   -- 'Introduction to Chemical Engineering'
 *     credits     SMALLINT,
 *     created_at  TIMESTAMPTZ DEFAULT now()
 *   );
 *
 * Row-Level Security:
 *   • SELECT: public (anon)
 *   • INSERT / UPDATE / DELETE: admin only
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured, paginationRange } from './core/apiClient.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'vault.service';

// ─── Semesters ────────────────────────────────────────────────────

/**
 * Fetch all semesters, ordered by number ascending.
 * @returns {Promise<ServiceResponse>}  data: Semester[]
 */
export async function getSemesters() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSemesters`);

  return serviceCall(
    () => client.from('semesters').select('*').order('number', { ascending: true }),
    `${SERVICE}.getSemesters`
  );
}

/**
 * Fetch a single semester by ID.
 * @param {string} semesterId
 * @returns {Promise<ServiceResponse>}  data: Semester | null
 */
export async function getSemesterById(semesterId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSemesterById`, null);

  return serviceCall(
    () => client.from('semesters').select('*').eq('id', semesterId).single(),
    `${SERVICE}.getSemesterById`
  );
}

/**
 * Create a semester — Admin only.
 * @param {{ number: number, label: string, description?: string }} payload
 * @returns {Promise<ServiceResponse>}  data: Semester
 */
export async function createSemester(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createSemester`, null);

  if (!payload.number || !payload.label) return fail('number and label are required.');

  return serviceCall(
    () => client.from('semesters').insert(payload).select().single(),
    `${SERVICE}.createSemester`
  );
}

/**
 * Update a semester — Admin only.
 * @param {string} semesterId
 * @param {{ label?: string, description?: string }} updates
 * @returns {Promise<ServiceResponse>}  data: Semester
 */
export async function updateSemester(semesterId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateSemester`, null);

  const allowed = ['label', 'description'];
  const safe = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) safe[key] = updates[key];
  }
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  return serviceCall(
    () => client.from('semesters').update(safe).eq('id', semesterId).select().single(),
    `${SERVICE}.updateSemester`
  );
}

/**
 * Delete a semester — Admin only.
 * Cascades to courses and their resources via FK constraint.
 * @param {string} semesterId
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteSemester(semesterId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteSemester`, null);

  logger.info(`[${SERVICE}.deleteSemester] Deleting id=${semesterId}`);
  return serviceCall(
    () => client.from('semesters').delete().eq('id', semesterId),
    `${SERVICE}.deleteSemester`
  );
}

// ─── Courses ──────────────────────────────────────────────────────

/**
 * Fetch all courses for a semester, ordered by code.
 * @param {string} semesterId
 * @returns {Promise<ServiceResponse>}  data: Course[]
 */
export async function getCoursesBySemester(semesterId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getCoursesBySemester`);

  return serviceCall(
    () => client
      .from('courses')
      .select('*')
      .eq('semester_id', semesterId)
      .order('code', { ascending: true }),
    `${SERVICE}.getCoursesBySemester`
  );
}

/**
 * Fetch a single course by ID, including its semester.
 * @param {string} courseId
 * @returns {Promise<ServiceResponse>}  data: Course & { semesters: Semester }
 */
export async function getCourseById(courseId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getCourseById`, null);

  return serviceCall(
    () => client.from('courses').select('*, semesters(*)').eq('id', courseId).single(),
    `${SERVICE}.getCourseById`
  );
}

/**
 * Create a course — Admin only.
 * @param {{ semester_id: string, code: string, name: string, credits?: number }} payload
 * @returns {Promise<ServiceResponse>}  data: Course
 */
export async function createCourse(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createCourse`, null);

  const required = ['semester_id', 'code', 'name'];
  for (const f of required) {
    if (!payload[f]) return fail(`Missing required field: ${f}.`);
  }

  return serviceCall(
    () => client.from('courses').insert(payload).select().single(),
    `${SERVICE}.createCourse`
  );
}

/**
 * Update a course — Admin only.
 * @param {string} courseId
 * @param {{ code?: string, name?: string, credits?: number }} updates
 * @returns {Promise<ServiceResponse>}  data: Course
 */
export async function updateCourse(courseId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateCourse`, null);

  const allowed = ['code', 'name', 'credits'];
  const safe = {};
  for (const key of allowed) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) safe[key] = updates[key];
  }
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  return serviceCall(
    () => client.from('courses').update(safe).eq('id', courseId).select().single(),
    `${SERVICE}.updateCourse`
  );
}

/**
 * Delete a course — Admin only.
 * @param {string} courseId
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteCourse(courseId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteCourse`, null);

  logger.info(`[${SERVICE}.deleteCourse] Deleting id=${courseId}`);
  return serviceCall(
    () => client.from('courses').delete().eq('id', courseId),
    `${SERVICE}.deleteCourse`
  );
}

// ─── Featured Books ───────────────────────────────────────────────

/**
 * Fetch curated / featured textbooks.
 *
 * Expected table:
 *   books (id, title, author, cover_url, description, featured BOOL, ...)
 *
 * @returns {Promise<ServiceResponse>}  data: Book[]
 */
export async function getFeaturedBooks() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getFeaturedBooks`);

  return serviceCall(
    () => client.from('books').select('*').eq('featured', true).order('title'),
    `${SERVICE}.getFeaturedBooks`
  );
}

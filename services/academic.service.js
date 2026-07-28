/**
 * services/academic.service.js
 * ─────────────────────────────────────────────────────────────────
 * Academic hierarchy service — academic years, semesters, subjects.
 *
 * This service owns the three-tier academic structure:
 *
 *   academic_years
 *       └── semesters  (odd / even per year)
 *               └── subjects  (courses within a semester)
 *
 * CRUD matrix
 * ───────────
 * Operation             | Auth required
 * ----------------------|---------------
 * Read (all GET fns)    | Public (anon)
 * Create / Update       | Admin or above
 * Delete                | Admin or above
 * Reorder subjects      | Admin or above
 *
 * NAMING
 * ──────
 * Functions follow the pattern: <verb><Entity>[By<Discriminator>]
 *   getAcademicYears()                 — all years
 *   getAcademicYearById(id)            — single year
 *   getAcademicYearWithSemesters(id)   — year + nested semesters
 *   getSemestersByYear(yearId)         — semesters for a year
 *   getSemesterWithSubjects(id)        — semester + nested subjects
 *   getSubjectsBySemester(semesterId)  — flat subject list
 *   getAllSubjects()                   — every subject, all semesters (Milestone 3.3)
 *   createSubject(payload)             — insert new subject
 *   updateSubject(id, updates)         — patch subject fields
 *   deleteSubject(id)                  — hard delete (cascades resources)
 *   reorderSubjects(orderedIds)        — bulk display_order update
 *
 * RELATED SERVICES
 * ────────────────
 * • vault.service.js   — legacy semester/course/book helpers (still
 *                        exported for backwards compat; prefer this service
 *                        for any new code).
 * • resource.service.js— individual file resources within a subject.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, serviceCall, notConfigured } from './core/apiClient.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'academic.service';

// ─── Internal helpers ─────────────────────────────────────────────

/**
 * Fields that can be safely written when creating/updating a subject.
 * Any extra keys in a payload are silently stripped before the DB call.
 * @type {string[]}
 */
const SUBJECT_WRITABLE_FIELDS = [
  'semester_id',
  'name',
  'code',           // legacy — use subject_code for new entries
  'subject_code',
  'course_type',
  'credits',
  'description',
  'display_order',
  'is_active',
];

/**
 * Allowed values for the course_type field.
 * Must match the subject_course_type ENUM in the database.
 * @type {readonly string[]}
 */
const COURSE_TYPES = Object.freeze(['Theory', 'Sessional']);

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
// ACADEMIC YEARS
// ═══════════════════════════════════════════════════════════════════

/**
 * Fetch all academic years, ordered by year_number ascending.
 *
 * @returns {Promise<ServiceResponse>}  data: AcademicYear[]
 *
 * @example
 * const { success, data } = await getAcademicYears();
 * // data → [{ id, year_number, label, is_active, … }, …]
 */
export async function getAcademicYears() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAcademicYears`);

  return serviceCall(
    () => client
      .from('academic_years')
      .select('*')
      .order('display_order', { ascending: true })
      .order('year_number',   { ascending: true }),
    `${SERVICE}.getAcademicYears`
  );
}

/**
 * Fetch a single academic year by its UUID.
 *
 * @param {string} yearId
 * @returns {Promise<ServiceResponse>}  data: AcademicYear | null
 */
export async function getAcademicYearById(yearId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAcademicYearById`, null);

  if (!yearId) return fail('yearId is required.');

  return serviceCall(
    () => client
      .from('academic_years')
      .select('*')
      .eq('id', yearId)
      .single(),
    `${SERVICE}.getAcademicYearById`
  );
}

/**
 * Fetch an academic year together with its two semesters, each including
 * the active subjects ordered by display_order.
 *
 * Useful for rendering a full year view without multiple round-trips.
 *
 * @param {string} yearId
 * @returns {Promise<ServiceResponse>}  data: AcademicYear & { semesters: Semester[] }
 */
export async function getAcademicYearWithSemesters(yearId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAcademicYearWithSemesters`, null);

  if (!yearId) return fail('yearId is required.');

  return serviceCall(
    () => client
      .from('academic_years')
      .select(`
        *,
        semesters (
          *,
          subjects (*)
        )
      `)
      .eq('id', yearId)
      .order('display_order',   { referencedTable: 'semesters',          ascending: true })
      .order('display_order',   { referencedTable: 'semesters.subjects', ascending: true })
      .single(),
    `${SERVICE}.getAcademicYearWithSemesters`
  );
}

/**
 * Fetch the full academic hierarchy — all years, their semesters, and
 * active subjects.  Use sparingly; prefer targeted queries for large datasets.
 *
 * @returns {Promise<ServiceResponse>}  data: AcademicYear[] (nested)
 */
export async function getFullAcademicStructure() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getFullAcademicStructure`);

  return serviceCall(
    () => client
      .from('academic_years')
      .select(`
        *,
        semesters (
          *,
          subjects (*)
        )
      `)
      .eq('is_active', true)
      .order('display_order', { ascending: true })
      .order('year_number',   { ascending: true })
      .order('display_order', { referencedTable: 'semesters',          ascending: true })
      .order('display_order', { referencedTable: 'semesters.subjects', ascending: true }),
    `${SERVICE}.getFullAcademicStructure`
  );
}


// ═══════════════════════════════════════════════════════════════════
// SEMESTERS
// ═══════════════════════════════════════════════════════════════════

/**
 * Fetch all semesters for a given academic year.
 *
 * @param {string} yearId
 * @returns {Promise<ServiceResponse>}  data: Semester[]
 */
export async function getSemestersByYear(yearId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSemestersByYear`);

  if (!yearId) return fail('yearId is required.');

  return serviceCall(
    () => client
      .from('semesters')
      .select('*')
      .eq('academic_year_id', yearId)
      .order('display_order',   { ascending: true })
      .order('semester_number', { ascending: true }),
    `${SERVICE}.getSemestersByYear`
  );
}

/**
 * Fetch all eight semesters (across all years), ordered globally.
 *
 * @returns {Promise<ServiceResponse>}  data: Semester[]
 */
export async function getAllSemesters() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAllSemesters`);

  return serviceCall(
    () => client
      .from('semesters')
      .select('*, academic_years(year_number, label)')
      .order('semester_number', { ascending: true }),
    `${SERVICE}.getAllSemesters`
  );
}

/**
 * Fetch a single semester by its UUID.
 *
 * @param {string} semesterId
 * @returns {Promise<ServiceResponse>}  data: Semester | null
 */
export async function getSemesterById(semesterId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSemesterById`, null);

  if (!semesterId) return fail('semesterId is required.');

  return serviceCall(
    () => client
      .from('semesters')
      .select('*, academic_years(*)')
      .eq('id', semesterId)
      .single(),
    `${SERVICE}.getSemesterById`
  );
}

/**
 * Fetch a semester together with its active subjects, ordered by display_order.
 *
 * @param {string} semesterId
 * @returns {Promise<ServiceResponse>}  data: Semester & { subjects: Subject[] }
 */
export async function getSemesterWithSubjects(semesterId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSemesterWithSubjects`, null);

  if (!semesterId) return fail('semesterId is required.');

  return serviceCall(
    () => client
      .from('semesters')
      .select(`
        *,
        subjects (*)
      `)
      .eq('id', semesterId)
      .order('display_order', { referencedTable: 'subjects', ascending: true })
      .single(),
    `${SERVICE}.getSemesterWithSubjects`
  );
}

/**
 * Update a semester's metadata — Admin only.
 * Only label, description, total_credits, and is_active can be changed.
 *
 * @param {string} semesterId
 * @param {{ label?: string, description?: string, total_credits?: number, is_active?: boolean }} updates
 * @returns {Promise<ServiceResponse>}  data: Semester
 */
export async function updateSemester(semesterId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateSemester`, null);

  if (!semesterId) return fail('semesterId is required.');

  const allowed = ['label', 'description', 'total_credits', 'is_active'];
  const safe    = _pick(updates, allowed);

  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  return serviceCall(
    () => client
      .from('semesters')
      .update(safe)
      .eq('id', semesterId)
      .select()
      .single(),
    `${SERVICE}.updateSemester`
  );
}


// ═══════════════════════════════════════════════════════════════════
// SUBJECTS
// ═══════════════════════════════════════════════════════════════════

/**
 * Fetch all subjects for a semester, ordered by display_order then name.
 *
 * @param {string} semesterId
 * @param {{ activeOnly?: boolean }} [options]
 * @returns {Promise<ServiceResponse>}  data: Subject[]
 */
export async function getSubjectsBySemester(semesterId, options = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSubjectsBySemester`);

  if (!semesterId) return fail('semesterId is required.');

  let query = client
    .from('subjects')
    .select('*')
    .eq('semester_id', semesterId)
    .order('display_order', { ascending: true })
    .order('name',          { ascending: true });

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  return serviceCall(() => query, `${SERVICE}.getSubjectsBySemester`);
}

/**
 * Fetch every subject across all semesters, with each subject's
 * semester (and that semester's academic year) joined in — for the
 * Subjects admin table (components/dashboard/SubjectsPanel.js, wired
 * up in Milestone 3.3), which manages the whole table at once rather
 * than one semester at a time, the same way AcademicYearsPanel.js /
 * SemestersPanel.js already manage their entire tiers. The one new
 * function this milestone adds to this file — every other export is
 * unchanged. Mirrors getAllSemesters()'s own "fetch everything, join
 * one level up" shape.
 *
 * @param {{ activeOnly?: boolean }} [options]
 * @returns {Promise<ServiceResponse>}  data: (Subject & { semesters: Semester & { academic_years: AcademicYear } })[]
 */
export async function getAllSubjects(options = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAllSubjects`);

  let query = client
    .from('subjects')
    .select('*, semesters(semester_number, label, academic_years(year_number, label))')
    .order('display_order', { ascending: true })
    .order('name',          { ascending: true });

  if (options.activeOnly) {
    query = query.eq('is_active', true);
  }

  return serviceCall(() => query, `${SERVICE}.getAllSubjects`);
}

/**
 * Fetch a single subject by its UUID, including its parent semester.
 *
 * @param {string} subjectId
 * @returns {Promise<ServiceResponse>}  data: Subject & { semesters: Semester }
 */
export async function getSubjectById(subjectId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSubjectById`, null);

  if (!subjectId) return fail('subjectId is required.');

  return serviceCall(
    () => client
      .from('subjects')
      .select('*, semesters(*)')
      .eq('id', subjectId)
      .single(),
    `${SERVICE}.getSubjectById`
  );
}

/**
 * Create a new subject — Admin only.
 *
 * Required fields: semester_id, name, credits
 * Optional fields: subject_code, course_type, code (legacy), description,
 *                  display_order, is_active
 *
 * After a successful insert the parent semester's total_credits
 * is recalculated via _recalculateSemesterCredits().
 *
 * @param {{
 *   semester_id:     string,
 *   name:            string,
 *   credits:         number,         // NUMERIC(3,1) — e.g. 1.5, 3.0, 4.5
 *   subject_code?:   string,         // optional department code, e.g. 'CHE 2101'
 *   course_type?:    'Theory'|'Sessional',  // defaults to 'Theory'
 *   code?:           string,         // legacy alias — prefer subject_code
 *   description?:    string,
 *   display_order?:  number,
 *   is_active?:      boolean,
 * }} payload
 * @returns {Promise<ServiceResponse>}  data: Subject
 */
export async function createSubject(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createSubject`, null);

  const required = ['semester_id', 'name', 'credits'];
  for (const f of required) {
    if (payload[f] === undefined || payload[f] === null || payload[f] === '') {
      return fail(`Missing required field: ${f}.`);
    }
  }

  if (payload.credits <= 0) return fail('credits must be greater than 0.');

  if (payload.course_type !== undefined && !COURSE_TYPES.includes(payload.course_type)) {
    return fail(`Invalid course_type '${payload.course_type}'. Allowed: ${COURSE_TYPES.join(', ')}.`);
  }

  const safe = _pick(payload, SUBJECT_WRITABLE_FIELDS);

  const result = await serviceCall(
    () => client.from('subjects').insert(safe).select().single(),
    `${SERVICE}.createSubject`
  );

  if (result.success) {
    await _recalculateSemesterCredits(client, payload.semester_id);
  }

  return result;
}

/**
 * Update an existing subject — Admin only.
 *
 * Allowed fields: name, code, credits, description, display_order, is_active
 * (semester_id cannot be changed; move via delete + create instead.)
 *
 * @param {string} subjectId
 * @param {Partial<Subject>} updates
 * @returns {Promise<ServiceResponse>}  data: Subject
 */
export async function updateSubject(subjectId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateSubject`, null);

  if (!subjectId) return fail('subjectId is required.');

  const allowed = ['name', 'code', 'subject_code', 'course_type', 'credits', 'description', 'display_order', 'is_active'];
  const safe    = _pick(updates, allowed);

  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  if (safe.credits !== undefined && safe.credits <= 0) {
    return fail('credits must be greater than 0.');
  }

  if (safe.course_type !== undefined && !COURSE_TYPES.includes(safe.course_type)) {
    return fail(`Invalid course_type '${safe.course_type}'. Allowed: ${COURSE_TYPES.join(', ')}.`);
  }

  const result = await serviceCall(
    () => client
      .from('subjects')
      .update(safe)
      .eq('id', subjectId)
      .select()
      .single(),
    `${SERVICE}.updateSubject`
  );

  // Recalculate credits if credits or is_active changed.
  if (result.success && (safe.credits !== undefined || safe.is_active !== undefined)) {
    const semesterId = result.data.semester_id;
    await _recalculateSemesterCredits(client, semesterId);
  }

  return result;
}

/**
 * Delete a subject — Admin only.
 *
 * Hard delete; the FK cascade on the `resources` table will also
 * remove any files linked to this subject.
 *
 * @param {string} subjectId
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteSubject(subjectId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteSubject`, null);

  if (!subjectId) return fail('subjectId is required.');

  // Fetch the semester_id before deletion so we can recalculate credits.
  const { data: subject, error: fetchErr } = await client
    .from('subjects')
    .select('semester_id')
    .eq('id', subjectId)
    .single();

  if (fetchErr) {
    logger.warn(`[${SERVICE}.deleteSubject] Could not fetch subject before delete:`, fetchErr.message);
  }

  logger.info(`[${SERVICE}.deleteSubject] Deleting subject id=${subjectId}`);

  const result = await serviceCall(
    () => client.from('subjects').delete().eq('id', subjectId),
    `${SERVICE}.deleteSubject`
  );

  if (result.success && subject?.semester_id) {
    await _recalculateSemesterCredits(client, subject.semester_id);
  }

  return result;
}

/**
 * Bulk-update display_order for a list of subjects — Admin only.
 *
 * Accepts an ordered array of subject UUIDs; assigns display_order
 * values 1, 2, 3, … matching their position in the array.
 *
 * This is the backend call for drag-and-drop reordering in the
 * Vault Console.
 *
 * @param {string[]} orderedIds  - Subject UUIDs in the desired display order.
 * @returns {Promise<ServiceResponse>}  data: null (fire-and-forget)
 *
 * @example
 * await reorderSubjects(['uuid-b', 'uuid-a', 'uuid-c']);
 * // Sets display_order: uuid-b=1, uuid-a=2, uuid-c=3
 */
export async function reorderSubjects(orderedIds) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.reorderSubjects`, null);

  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    return fail('orderedIds must be a non-empty array of subject UUIDs.');
  }

  // Build individual PATCH calls. Supabase JS v2 does not support a single
  // bulk-upsert with different values per row via the JS client cleanly, so
  // we use a Promise.all over individual updates.  For typical semester
  // sizes (≤ 20 subjects) this is fine.
  const updates = orderedIds.map((id, index) =>
    client
      .from('subjects')
      .update({ display_order: index + 1 })
      .eq('id', id)
  );

  try {
    const results = await Promise.all(updates);
    const firstError = results.find(r => r.error);
    if (firstError) {
      const msg = firstError.error.message || 'Bulk reorder failed.';
      logger.warn(`[${SERVICE}.reorderSubjects]`, msg);
      return fail(msg);
    }
    logger.info(`[${SERVICE}.reorderSubjects] Reordered ${orderedIds.length} subjects.`);
    return ok(null);
  } catch (err) {
    logger.error(`[${SERVICE}.reorderSubjects] Unexpected error:`, err);
    return fail(err.message ?? 'Unexpected error during reorder.');
  }
}

/**
 * Toggle the is_active flag of a subject — Admin only.
 * Convenience wrapper around updateSubject.
 *
 * @param {string}  subjectId
 * @param {boolean} isActive
 * @returns {Promise<ServiceResponse>}  data: Subject
 */
export async function setSubjectActive(subjectId, isActive) {
  return updateSubject(subjectId, { is_active: Boolean(isActive) });
}


// ═══════════════════════════════════════════════════════════════════
// INTERNAL HELPERS
// ═══════════════════════════════════════════════════════════════════

/**
 * Recalculate and persist the total_credits for a semester.
 *
 * Sums credits of all *active* subjects.  Called automatically after
 * createSubject, updateSubject (when credits/is_active changes), and
 * deleteSubject.
 *
 * Fire-and-forget — callers do not need to await this; failures are
 * logged but do not surface as errors to the user.
 *
 * @param {import('@supabase/supabase-js').SupabaseClient} client
 * @param {string} semesterId
 * @returns {Promise<void>}
 * @private
 */
async function _recalculateSemesterCredits(client, semesterId) {
  try {
    const { data: subjects, error } = await client
      .from('subjects')
      .select('credits')
      .eq('semester_id', semesterId)
      .eq('is_active', true);

    if (error) {
      logger.warn(`[${SERVICE}._recalculateSemesterCredits] Fetch failed:`, error.message);
      return;
    }

    const total = (subjects ?? []).reduce((sum, s) => sum + (s.credits ?? 0), 0);

    const { error: updateError } = await client
      .from('semesters')
      .update({ total_credits: total })
      .eq('id', semesterId);

    if (updateError) {
      logger.warn(`[${SERVICE}._recalculateSemesterCredits] Update failed:`, updateError.message);
    } else {
      logger.info(`[${SERVICE}._recalculateSemesterCredits] Semester ${semesterId} → ${total} credits.`);
    }
  } catch (err) {
    logger.error(`[${SERVICE}._recalculateSemesterCredits] Unexpected error:`, err);
  }
}

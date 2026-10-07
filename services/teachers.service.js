/**
 * services/teachers.service.js
 * ─────────────────────────────────────────────────────────────────
 * Department Teacher Directory (UI Polish phase, spec §12). Public
 * read at /pages/teachers (pages/teachers/TeachersPage.js), Admin/
 * Super Admin CRUD at /admin/teachers (pages/admin/
 * AdminTeachersPage.js). Companion to database/migrations/
 * 017_department_teachers.sql.
 *
 * department_teachers is public-SELECT ("department_teachers_select_
 * public" — anon included, see that migration), so getTeachers()
 * needs no signed-in session — same "browse without an account"
 * precedent resource.service.js#getResources() and students.
 * service.js#getStudents() already set.
 *
 * "An inactive teacher is hidden from the public directory" is
 * enforced here, at the query layer, not through RLS — same reasoning
 * students.service.js's own header gives for batches.is_active: the
 * table stays fully public-readable at the database layer (017 never
 * restricts SELECT to active rows), and getTeachers()'s default
 * `activeOnly: true` is a directory *display* decision, not a
 * security one. The Admin Teacher Manager passes `activeOnly: false`
 * to manage every row, active or not.
 *
 * NAMING — mirrors resource.service.js / students.service.js's
 * <verb><Entity> convention.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import { getPublicUrl, TEACHER_PHOTOS_BUCKET } from './storage.service.js';

const SERVICE = 'teachers.service';

/**
 * The 5 fixed teacher titles — mirrors migration 017/022's own
 * department_teachers_title_valid CHECK constraint exactly.
 *
 * FEATURE 5 (Head of Department) added 'Head of Department' via
 * 022_folder_nav_external_url_hod.sql, widening the DB constraint
 * alongside this array. It is NOT a new application role — this is
 * still just one more value for the Teacher Directory's existing
 * `title` column; profiles.role (Super Admin / Admin / Student) is
 * untouched. Appended at the end, not placed first (the feature
 * brief's own example list ordered it first): TeacherFormDialog.js's
 * title <select> defaults an unset value to `titles[0]` (see that
 * file's createSelectField call), so putting it first would make
 * "Head of Department" the pre-selected title for every newly-added
 * teacher — a footgun for a rank exactly one person should ever hold.
 * @readonly
 */
export const TEACHER_TITLES = Object.freeze([
  'Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer',
  'Head of Department',
]);

/**
 * Fields that can be safely written when creating/updating a teacher.
 * `is_active` and `display_order` are both included — unlike
 * students.service.js's STUDENT_WRITABLE_FIELDS, the Admin Teacher
 * Manager is this table's only writer and does expose both (spec
 * §12's "active state" and "display order" columns aren't background
 * plumbing here — reordering and retiring a teacher without deleting
 * them are real Manager actions).
 *
 * FINAL PRE-LAUNCH FIX: `photo_path` (018) joins `photo_url` here —
 * TeacherFormDialog.js now uploads a photo instead of asking the
 * admin to paste a URL (see that dialog's own header), and
 * AdminTeachersPage.js writes the resulting Storage path through this
 * same allowlist like any other field. `photo_url` stays writable too
 * (never removed) so a legacy externally-hosted photo_url a row
 * already has keeps working untouched until it's replaced.
 * @type {string[]}
 */
const TEACHER_WRITABLE_FIELDS = ['name', 'email', 'photo_url', 'photo_path', 'title', 'display_order', 'is_active'];

/**
 * Strip unknown keys from an object, keeping only those in the
 * allowlist — same helper every other service module keeps its own
 * copy of; see students.service.js#_pick()'s own comment for why it
 * isn't shared.
 */
function _pick(obj, allowlist) {
  return allowlist.reduce((acc, key) => {
    if (Object.prototype.hasOwnProperty.call(obj, key)) acc[key] = obj[key];
    return acc;
  }, {});
}

/**
 * Resolves a teacher's public photo URL — FINAL PRE-LAUNCH FIX.
 * photo_path (018, set by AdminTeachersPage.js's upload flow) wins
 * over the legacy photo_url (017 — a plain admin-pasted external URL
 * this app never uploaded and must not try to resolve as a Storage
 * path) whenever both are set. Every existing caller of getTeachers()
 * (TeacherCard.js, AdminTeachersPage.js's own row list, …) keeps
 * reading a plain `photo_url` string either way, so nothing
 * downstream needs to change. Async only for that resolution —
 * getPublicUrl() does no network call, just URL construction from an
 * already-cached client (storage.service.js's own doc comment) — same
 * shape students.service.js#_flattenBatch() already uses for its own
 * avatar_url.
 * @param {object} row
 */
async function _resolvePhoto(row) {
  const { photo_path, photo_url, ...rest } = row;
  return {
    ...rest,
    photo_path,
    photo_url: photo_path ? await getPublicUrl(TEACHER_PHOTOS_BUCKET, photo_path) : photo_url,
  };
}

/**
 * Directory-order teacher list.
 *
 * @param {{ activeOnly?: boolean }} [options] - default true; hides
 *   teachers marked inactive (see this file's header). The Admin
 *   Teacher Manager passes `{ activeOnly: false }` to see everyone.
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Teacher[]
 */
export async function getTeachers({ activeOnly = true } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getTeachers`, []);

  let query = client.from('department_teachers').select('*');
  if (activeOnly) query = query.eq('is_active', true);

  query = query.order('display_order', { ascending: true }).order('name', { ascending: true });

  const result = await serviceCall(() => query, `${SERVICE}.getTeachers`);
  if (!result.success) return result;
  return ok(await Promise.all(result.data.map(_resolvePhoto)));
}

/**
 * Create a teacher — Admin only (RLS: department_teachers_insert_admin).
 *
 * Required: name, email, title (one of TEACHER_TITLES).
 *
 * @param {{
 *   name: string, email: string, title: string,
 *   photo_url?: string, photo_path?: string, display_order?: number, is_active?: boolean,
 * }} payload
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Teacher
 */
export async function createTeacher(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createTeacher`, null);

  const required = ['name', 'email', 'title'];
  for (const f of required) {
    if (!payload?.[f] || (typeof payload[f] === 'string' && !payload[f].trim())) {
      return fail(`Missing required field: ${f}.`);
    }
  }
  if (!TEACHER_TITLES.includes(payload.title)) {
    return fail(`title must be one of: ${TEACHER_TITLES.join(', ')}.`);
  }

  const safe = _pick(payload, TEACHER_WRITABLE_FIELDS);

  return serviceCall(
    () => client.from('department_teachers').insert(safe).select().single(),
    `${SERVICE}.createTeacher`
  );
}

/**
 * Update an existing teacher — Admin only.
 *
 * @param {string} teacherId
 * @param {Partial<{
 *   name: string, email: string, title: string,
 *   photo_url: string, photo_path: string, display_order: number, is_active: boolean,
 * }>} updates
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Teacher
 */
export async function updateTeacher(teacherId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateTeacher`, null);

  if (!teacherId) return fail('teacherId is required.');

  const safe = _pick(updates, TEACHER_WRITABLE_FIELDS);
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  if (safe.name !== undefined && !safe.name.trim()) return fail('name cannot be blank.');
  if (safe.email !== undefined && !safe.email.trim()) return fail('email cannot be blank.');
  if (safe.title !== undefined && !TEACHER_TITLES.includes(safe.title)) {
    return fail(`title must be one of: ${TEACHER_TITLES.join(', ')}.`);
  }

  return serviceCall(
    () => client.from('department_teachers').update(safe).eq('id', teacherId).select().single(),
    `${SERVICE}.updateTeacher`
  );
}

/**
 * Delete a teacher — Admin only. A plain row delete: nothing else in
 * 017's schema references a teacher row.
 *
 * @param {string} teacherId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
export async function deleteTeacher(teacherId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteTeacher`, null);

  if (!teacherId) return fail('teacherId is required.');

  return serviceCall(
    () => client.from('department_teachers').delete().eq('id', teacherId),
    `${SERVICE}.deleteTeacher`
  );
}

export default { TEACHER_TITLES, getTeachers, createTeacher, updateTeacher, deleteTeacher };

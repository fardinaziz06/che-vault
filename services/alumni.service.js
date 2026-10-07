/**
 * services/alumni.service.js
 * ─────────────────────────────────────────────────────────────────
 * Alumni Directory. Public read at /pages/alumni (pages/alumni/
 * AlumniPage.js), Admin/Super Admin CRUD at /admin/alumni (pages/
 * admin/AdminAlumniPage.js). Companion to database/migrations/
 * 024_alumni_directory.sql.
 *
 * WHY A SEPARATE SERVICE/TABLE — alumni are NOT current students.
 * Students are claim-able directory rows tied to an admission batch
 * and to onboarding requests (students.service.js); alumni are
 * graduates whose information (position, organization, higher
 * studies, …) changes on its own schedule. Same architecture, its own
 * data, so neither can constrain the other later. There is no alumni
 * role — alumni are plain directory entries, managed by Admin/Super
 * Admin exactly like department_teachers (teachers.service.js).
 *
 * GUEST ACCESS — `alumni` is publicly readable ("alumni_select_
 * public", anon included), so getAlumni() needs no signed-in session:
 * anyone can browse the directory and open a profile — the same
 * "browse without an account" precedent teachers.service.js and
 * students.service.js already set. Unlike those two, "inactive" is
 * enforced by RLS as well (an inactive alumnus is invisible to
 * everyone but Admin/Super Admin — see the migration), so the Admin
 * manager's `activeOnly: false` can only ever return the extra rows
 * to an admin; a guest passing it gets the same active-only list.
 *
 * NAMING — mirrors the <verb><Entity> convention of the other
 * services. "Alumni" is used for one record as well as the list (the
 * table name), so the functions are createAlumni()/updateAlumni()/
 * deleteAlumni() rather than a gendered singular.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import { getPublicUrl, ALUMNI_PHOTOS_BUCKET } from './storage.service.js';

const SERVICE = 'alumni.service';

/** Mirrors migration 024's alumni_graduation_year_range CHECK exactly. */
export const ALUMNI_GRADUATION_YEAR_MIN = 1960;
export const ALUMNI_GRADUATION_YEAR_MAX = 2100;

/**
 * Fields that can be safely written when creating/updating an alumni
 * record. `photo_path` is written by AdminAlumniPage.js after its own
 * Storage upload, through this same allowlist like any other field.
 * @type {string[]}
 */
const ALUMNI_WRITABLE_FIELDS = [
  'full_name', 'graduation_year', 'current_position', 'organization',
  'specialization', 'location', 'higher_studies', 'profile_url',
  'bio', 'photo_path', 'is_active',
];

/**
 * Optional text columns. Migration 024's alumni_optional_text_not_blank
 * CHECK means "unknown" is stored as NULL, never as '' — so blanks are
 * normalised to null before they reach the database.
 */
const OPTIONAL_TEXT_FIELDS = [
  'current_position', 'organization', 'specialization', 'location',
  'higher_studies', 'profile_url', 'bio', 'photo_path',
];

/** Strip unknown keys — same per-service helper as students/teachers.service.js. */
function _pick(obj, allowlist) {
  return allowlist.reduce((acc, key) => {
    if (Object.prototype.hasOwnProperty.call(obj ?? {}, key)) acc[key] = obj[key];
    return acc;
  }, {});
}

/**
 * True only for an absolute http(s) URL. profile_url becomes an
 * `<a href>` on the public page, so anything else (javascript:, data:,
 * mailto:, …) must never be linked — this is the render-time twin of
 * migration 024's alumni_profile_url_http CHECK.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isHttpUrl(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^\s]+$/i.test(value)) return false;
  try {
    const { protocol, hostname } = new URL(value);
    return (protocol === 'http:' || protocol === 'https:') && hostname.length > 0;
  } catch {
    return false;
  }
}

/**
 * Turns whatever an admin typed into a storable profile link: trims,
 * treats blank as "none" (null), and adds https:// when no scheme was
 * typed ("linkedin.com/in/x" → "https://linkedin.com/in/x"). A value
 * that DOES carry a scheme is left alone so a bad one ("javascript:…")
 * is rejected by isHttpUrl() rather than quietly "fixed".
 * @param {unknown} raw
 * @returns {string|null}
 */
export function normalizeProfileUrl(raw) {
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim();
  if (!value) return null;
  return /^[a-z][a-z0-9+.-]*:/i.test(value) ? value : `https://${value}`;
}

/**
 * Trim strings, blank optional text → null, year → number, link →
 * normalised. Only touches keys actually present, so partial updates
 * stay partial.
 */
function _normalise(safe) {
  const out = { ...safe };
  if ('full_name' in out) out.full_name = String(out.full_name ?? '').trim();
  if ('graduation_year' in out) {
    const raw = out.graduation_year;
    out.graduation_year = (raw === '' || raw === null || raw === undefined) ? NaN : Number(raw);
  }
  for (const key of OPTIONAL_TEXT_FIELDS) {
    if (!(key in out)) continue;
    if (key === 'profile_url') { out.profile_url = normalizeProfileUrl(out.profile_url); continue; }
    const v = out[key] === null || out[key] === undefined ? '' : String(out[key]).trim();
    out[key] = v || null;
  }
  return out;
}

/** @returns {string|null} a user-facing message, or null when valid. */
function _validate(fields, { requireAll }) {
  if (requireAll || 'full_name' in fields) {
    if (!fields.full_name) return 'Full name is required.';
  }
  if (requireAll || 'graduation_year' in fields) {
    const y = fields.graduation_year;
    if (!Number.isInteger(y) || y < ALUMNI_GRADUATION_YEAR_MIN || y > ALUMNI_GRADUATION_YEAR_MAX) {
      return `Batch / graduation year must be a whole year between ${ALUMNI_GRADUATION_YEAR_MIN} and ${ALUMNI_GRADUATION_YEAR_MAX}.`;
    }
  }
  if ('profile_url' in fields && fields.profile_url !== null && !isHttpUrl(fields.profile_url)) {
    return 'Profile link must be a valid web address starting with http:// or https://.';
  }
  return null;
}

/**
 * Prepares one row for every consumer: attaches the public `photo_url`
 * resolved from `photo_path` (no network call — getPublicUrl() only
 * builds a URL from the cached client), so cards/modals/the admin list
 * all read one plain string, the same shape the teacher service gives
 * its consumers. Also the single choke point for links: a `profile_url`
 * that is not a plain http(s) URL is dropped to null (migration 024's
 * CHECK already prevents one being stored — this is defence in depth),
 * so the service-free components in components/alumni/ can put
 * whatever they receive straight into an `href`.
 */
async function _prepare(row) {
  const { photo_path, profile_url } = row;
  return {
    ...row,
    photo_url: photo_path ? await getPublicUrl(ALUMNI_PHOTOS_BUCKET, photo_path) : null,
    profile_url: isHttpUrl(profile_url) ? profile_url : null,
  };
}

/**
 * Directory-order alumni list — newest batch first, then by name.
 *
 * @param {{ activeOnly?: boolean }} [options] - default true. The Admin
 *   manager passes `{ activeOnly: false }` to see inactive records too
 *   (RLS returns them to admins only).
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Alumni[]
 */
export async function getAlumni({ activeOnly = true } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getAlumni`, []);

  let query = client.from('alumni').select('*');
  if (activeOnly) query = query.eq('is_active', true);

  query = query
    .order('graduation_year', { ascending: false })
    .order('full_name', { ascending: true });

  const result = await serviceCall(() => query, `${SERVICE}.getAlumni`);
  if (!result.success) return result;
  return ok(await Promise.all(result.data.map(_prepare)));
}

/**
 * Create an alumni record — Admin only (RLS: alumni_insert_admin).
 *
 * Required: full_name, graduation_year. Everything else is optional.
 *
 * @param {{
 *   full_name: string, graduation_year: number|string,
 *   current_position?: string, organization?: string, specialization?: string,
 *   location?: string, higher_studies?: string, profile_url?: string,
 *   bio?: string, photo_path?: string, is_active?: boolean,
 * }} payload
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Alumni
 */
export async function createAlumni(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createAlumni`, null);

  const safe = _normalise(_pick(payload, ALUMNI_WRITABLE_FIELDS));
  const problem = _validate(safe, { requireAll: true });
  if (problem) return fail(problem);

  return serviceCall(
    () => client.from('alumni').insert(safe).select().single(),
    `${SERVICE}.createAlumni`
  );
}

/**
 * Update an existing alumni record — Admin only.
 *
 * @param {string} alumniId
 * @param {Partial<Parameters<typeof createAlumni>[0]>} updates
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Alumni
 */
export async function updateAlumni(alumniId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateAlumni`, null);

  if (!alumniId) return fail('alumniId is required.');

  const picked = _pick(updates, ALUMNI_WRITABLE_FIELDS);
  if (!Object.keys(picked).length) return fail('No valid update fields provided.');

  const safe = _normalise(picked);
  const problem = _validate(safe, { requireAll: false });
  if (problem) return fail(problem);

  return serviceCall(
    () => client.from('alumni').update(safe).eq('id', alumniId).select().single(),
    `${SERVICE}.updateAlumni`
  );
}

/**
 * Delete an alumni record — Admin only. A plain row delete: nothing
 * else references an alumni row. (Removing the photo file from Storage
 * is AdminAlumniPage.js's job, same split as the teacher manager.)
 *
 * @param {string} alumniId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
export async function deleteAlumni(alumniId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteAlumni`, null);

  if (!alumniId) return fail('alumniId is required.');

  return serviceCall(
    () => client.from('alumni').delete().eq('id', alumniId),
    `${SERVICE}.deleteAlumni`
  );
}

export default {
  ALUMNI_GRADUATION_YEAR_MIN, ALUMNI_GRADUATION_YEAR_MAX,
  isHttpUrl, normalizeProfileUrl,
  getAlumni, createAlumni, updateAlumni, deleteAlumni,
};

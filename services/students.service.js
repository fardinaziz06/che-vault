/**
 * services/students.service.js
 * ─────────────────────────────────────────────────────────────────
 * Public Student Directory (Sprint 2 Phase 2). Read-only — no create/
 * update/delete here by design (see this sprint's own "No editing.
 * No claiming. No admin CRUD." scope note); Admin CRUD and profile
 * claiming are later phases against this same schema.
 *
 * Both tables migration 013_batch_and_student_directory.sql shipped
 * are public-SELECT ("students_select_public" / "batches_select_public"
 * — anon included), so every function below needs no signed-in
 * session, the same "browse without an account" precedent
 * resource.service.js's getResources() already sets for the Vault.
 *
 * No students_with_context view exists — 013 shipped database
 * structure only, no view, no service layer (see that migration's
 * own header comment). getStudents() below recreates the same
 * *flattened, pre-joined* row shape resources_with_context already
 * hands resource.service.js's callers, just built here at the
 * service layer instead of in SQL: every row comes back already
 * carrying batch_label / batch_intake_year, so StudentCard.js never
 * needs to know a `batches` table exists at all — the same
 * "components stay content-agnostic, services own the joins"
 * boundary this project keeps everywhere else.
 *
 * "Inactive batches are hidden from students but kept in the
 * database" (batches.is_active's own column intent, per
 * database/README.md) is enforced here, at the query layer, not
 * through RLS — both tables stay fully public-readable at the
 * database layer on purpose (013 never restricts SELECT to active
 * rows; hiding inactive batches is a directory *display* decision,
 * not a security one). getStudents()'s default `activeOnly: true`
 * inner-joins on `batches!inner` specifically so a deactivated
 * batch's students disappear from this directory without touching a
 * single RLS policy or migration.
 *
 * NAMING — mirrors resource.service.js's <verb><Entity> convention.
 *
 * ADMIN CRUD (Sprint 2 Phase 3 — Admin Student Manager): the "No
 * editing. No claiming. No admin CRUD here by design" note above
 * described this file exactly through Phase 2, and remains true for
 * getBatches()/getStudents() themselves — neither changes below, and
 * the public Student Directory (pages/students/) keeps calling them
 * exactly as it already did. What changes is that "later phase" has
 * arrived: createStudent/updateStudent/deleteStudent and
 * createBatch/updateBatch/deleteBatch are added further down, for the
 * new Admin Student Manager (pages/admin/AdminStudentsPage.js) only.
 * Same writable-fields-allowlist + serviceCall() shape every other
 * service's writes already use (see resource.service.js /
 * academic.service.js) — no new pattern introduced.
 *
 * One consequence worth flagging: AdminStudentsPage.js always calls
 * getBatches({ activeOnly: false }) and getStudents({ activeOnly:
 * false, ... }) explicitly, deliberately NOT relying on either
 * function's own `activeOnly: true` default. That default exists so
 * a deactivated batch's students disappear from the *public*
 * directory (see this header above) — an admin managing students
 * needs the opposite: a batch that's been switched to Inactive must
 * stay fully visible, filterable, and editable here, or there'd be no
 * way to reassign its students or reactivate it again. Neither read
 * function's default changes; the admin page just never leans on it.
 *
 * PROFILE CLAIMING (Sprint 2 Phase 4 — Student Profile Claiming,
 * RETIRED by pre-launch fix #3 below): getMyClaimedStudent()/
 * adminRemoveClaim() remain exactly as this phase shipped them —
 * neither is part of what fix #3 changes (an already-approved claim
 * still reads/clears exactly the same way it always did). What's
 * gone is claimStudentProfile() itself: self-service claiming no
 * longer exists on either side (the RPC it called,
 * claim_student_profile(), now unconditionally raises — see
 * database/migrations/020_student_profile_claim_requests.sql).
 *
 * ADMIN-APPROVED CLAIM REQUESTS (pre-launch fix #3): a signed-in,
 * unclaimed user could no longer claim a row outright — the row
 * stayed unclaimed until an Admin/Super Admin reviewed the request
 * (getClaimRequests(), then approveClaimRequest() or
 * rejectClaimRequest()), and approving became the only path that sets
 * claimed_profile_id. That review half is unchanged below.
 *
 * STUDENT-SUBMITTED PROFILES (pre-launch fix #3b,
 * database/migrations/021_student_profile_requests.sql): what changed
 * is WHAT gets requested. A student no longer has to find themselves
 * in the official directory first — submitStudentProfileRequest()
 * sends their OWN profile information (name, roll, batch, department,
 * optional photo — the account email is derived server-side, not sent)
 * for review, and the official
 * `students` row is created (or, when the submitted roll already
 * exists, linked) by approveClaimRequest() at approval time, never
 * before. submitClaimRequest() is gone from this file entirely; the
 * RPC behind it now unconditionally raises (021, Section 3).
 * getMyProfileRequest() is the requester's own side of the same
 * table — their latest request's status, so the Students page and the
 * Account page can both show "pending" / "declined: <reason>" /
 * "create your profile" from one source of truth.
 *
 * Every function in this section is a thin wrapper around a
 * migration 020/021 RPC or the claim_requests_with_context view they
 * define — see those migrations for why each write happens there and
 * not through an RLS policy on this file's side.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import { getPublicUrl, STUDENT_AVATARS_BUCKET } from './storage.service.js';
import { isInRange } from '../utils/validators.js';

const SERVICE = 'students.service';

// Aliased so both the embed itself and any `.eq('batch.…')` filter
// on it (see getStudents() below) refer to it by the same short name
// — PostgREST embedded-resource filters address the relationship by
// whatever alias the select gave it, not the underlying table name.
const BATCH_EMBED = 'batch:batches!inner(id, label, intake_year, is_active, display_order)';

/**
 * Flattens the embedded `batch` object onto the row — see this
 * file's header for why this lives here instead of a DB view — and
 * resolves a self-uploaded avatar's public URL.
 *
 * FINAL PRE-LAUNCH FIX: avatar_path (018) is the path of a photo the
 * student uploaded themselves via updateMyStudentAvatar() below, into
 * the `student-avatars` bucket. When set, it wins over the legacy
 * avatar_url (013 — a plain admin-pasted external URL this app never
 * uploaded and must not try to resolve as a Storage path) — every
 * existing caller of getStudents()/getMyClaimedStudent()
 * (StudentCard.js, AccountPage.js, …) keeps reading a plain
 * `avatar_url` string either way, so nothing downstream needs to
 * change. Async only for that resolution: getPublicUrl() does no
 * network call, just URL construction from an already-cached client
 * (storage.service.js's own doc comment) — same shape
 * settings.service.js#_toSettingsShape() already uses for its own
 * logoUrl/bannerUrl.
 *
 * @param {object} row
 */
async function _flattenBatch(row) {
  const { batch, avatar_path, avatar_url, ...rest } = row;
  return {
    ...rest,
    avatar_path,
    avatar_url: avatar_path ? await getPublicUrl(STUDENT_AVATARS_BUCKET, avatar_path) : avatar_url,
    batch_label: batch?.label ?? null,
    batch_intake_year: batch?.intake_year ?? null,
  };
}

/**
 * All batches, ordered for display — used to populate the
 * directory's batch filter dropdown (StudentToolbar.js).
 *
 * @param {{ activeOnly?: boolean }} [options] - default true; hides
 *   batches marked inactive (see this file's header).
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Batch[]
 */
export async function getBatches({ activeOnly = true } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getBatches`);

  let query = client.from('batches').select('*');
  if (activeOnly) query = query.eq('is_active', true);

  query = query
    .order('display_order', { ascending: true })
    .order('intake_year', { ascending: true });

  return serviceCall(() => query, `${SERVICE}.getBatches`);
}

/**
 * Filtered Student Directory list. Every row comes back flattened
 * with batch_label / batch_intake_year — see this file's header.
 *
 * StudentsPage.js currently calls this once per page load with just
 * `{ activeOnly: true }` and does search/batch filtering client-side
 * (same "fetch once, filter in memory" shape as VaultPage.js's flat
 * semester view) — batchId/search are accepted here too so this
 * function stays genuinely reusable rather than hard-coding today's
 * one caller into its shape.
 *
 * @param {{
 *   batchId?: string,
 *   search?: string,      // matches full_name OR nickname, case-insensitive substring
 *   activeOnly?: boolean, // default true — see this file's header
 *   limit?: number,
 * }} [filters]
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Student[]
 */
export async function getStudents({ batchId, search, activeOnly = true, limit } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getStudents`);

  let query = client.from('students').select(`*, ${BATCH_EMBED}`);

  if (activeOnly) query = query.eq('batch.is_active', true);
  if (batchId) query = query.eq('batch_id', batchId);

  const trimmed = (search ?? '').trim();
  if (trimmed) {
    // Same `.or(col.ilike.…,col2.ilike.…)` shape search.service.js
    // already uses for multi-column search — see that file's header.
    const pattern = `%${trimmed}%`;
    query = query.or(`full_name.ilike.${pattern},nickname.ilike.${pattern}`);
  }

  query = query.order('full_name', { ascending: true });
  if (limit) query = query.limit(limit);

  const result = await serviceCall(() => query, `${SERVICE}.getStudents`);
  if (!result.success) return result;
  return ok(await Promise.all(result.data.map(_flattenBatch)));
}

// ═══════════════════════════════════════════════════════════════════
// ADMIN CRUD — Sprint 2 Phase 3 (Admin Student Manager)
// ═══════════════════════════════════════════════════════════════════
// Everything below is new this phase. getBatches()/getStudents() above
// are completely unchanged — see this file's header for why. Mirrors
// resource.service.js / academic.service.js's write shape exactly: a
// local _pick() + writable-fields allowlist, a required-fields check
// up front, serviceCall() for the actual Supabase round trip — no new
// pattern introduced. Two schema-specific wrinkles this table pair
// has that Subjects/Resources don't get their own small helper/doc
// note where they come up: student_roll must reach Supabase as NULL
// rather than '' (see _normalizeRoll()), and deleteBatch() has to
// translate a foreign-key violation into a friendly message, because
// students.batch_id -> batches.id is ON DELETE RESTRICT (not CASCADE
// the way subjects.semester_id is) — a batch that still has students
// in it physically cannot be deleted, not just "shouldn't be".

/**
 * Fields that can be safely written when creating/updating a student.
 * `claimed_profile_id` is deliberately excluded — that's the future
 * profile-claiming workflow's own column to write (013's own "no
 * claiming workflow yet" note; this phase's own Out of Scope list),
 * not Admin CRUD's.
 *
 * FINAL ADMIN MICRO-FIX: `avatar_path` (018) joins `avatar_url` here —
 * AddStudentDialog.js/EditStudentDialog.js now upload a photo through
 * pages/admin/AdminStudentsPage.js instead of asking the admin to
 * paste a URL (see that page's own onAddStudentSubmit/onEditSubmit),
 * which writes the resulting Storage path through this same allowlist
 * like any other field — this was the one piece 018 shipped without
 * (see that migration's own comment on students.avatar_path: "never
 * written directly by admin CRUD" was accurate until now). `avatar_url`
 * stays writable too (never removed, and never written by the admin
 * dialogs going forward) so a row's existing legacy externally-hosted
 * avatar_url keeps working untouched until an admin or the student
 * themself replaces it with an uploaded photo — see
 * _flattenBatch()'s own comment above for the read-side precedence.
 * @type {string[]}
 */
const STUDENT_WRITABLE_FIELDS = [
  'batch_id', 'full_name', 'nickname', 'facebook_url',
  'department', 'student_roll', 'avatar_url', 'avatar_path', 'bio',
];

/**
 * Fields that can be safely written when creating/updating a batch.
 * `display_order` is included for forward-compatibility (mirrors
 * academic.service.js#updateSubject's own allowlist, which lists
 * display_order even though no dialog sets it yet) — no dialog this
 * phase exposes a field for it; new batches sort by whatever
 * display_order's own database default puts them at.
 * @type {string[]}
 */
const BATCH_WRITABLE_FIELDS = ['label', 'intake_year', 'is_active', 'display_order'];

/**
 * Strip unknown keys from an object, keeping only those in the
 * allowlist — same helper, kept local to this file, that every other
 * service module defines for itself (resource.service.js,
 * academic.service.js); see those files' own copies for why it isn't
 * shared.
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

/**
 * Trims `student_roll` and converts an empty string to `null`. 013's
 * own CHECK constraint (students_student_roll_not_blank) allows NULL
 * ("unknown roll") but rejects '' — an Add/Edit Student dialog's roll
 * field left blank must reach Supabase as `null`, never ''. Returns
 * `undefined` unchanged, so updateStudent()'s "this field wasn't
 * provided at all" case (from _pick()) is preserved rather than
 * turned into an explicit null-out of a value the caller never meant
 * to touch.
 * @param {string|null|undefined} value
 * @returns {string|null|undefined}
 */
function _normalizeRoll(value) {
  if (value === undefined) return undefined;
  const trimmed = (value ?? '').trim();
  return trimmed || null;
}

/**
 * Create a student — Admin only (RLS: students_write_admin — see
 * database/README.md's RLS section).
 *
 * Required: full_name, batch_id.
 *
 * @param {{
 *   batch_id: string, full_name: string, nickname?: string,
 *   facebook_url?: string, department?: string, student_roll?: string,
 *   avatar_url?: string, bio?: string,
 * }} payload
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Student
 */
export async function createStudent(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createStudent`, null);

  const required = ['full_name', 'batch_id'];
  for (const f of required) {
    if (!payload?.[f] || (typeof payload[f] === 'string' && !payload[f].trim())) {
      return fail(`Missing required field: ${f}.`);
    }
  }

  const safe = _pick(payload, STUDENT_WRITABLE_FIELDS);
  if (safe.student_roll !== undefined) safe.student_roll = _normalizeRoll(safe.student_roll);

  const result = await serviceCall(
    () => client.from('students').insert(safe).select().single(),
    `${SERVICE}.createStudent`
  );

  // 013's UNIQUE(batch_id, student_roll) — see this section's own
  // header for why a friendly translation lives here rather than
  // surfacing the raw Postgres message.
  if (!result.success && result.code === '23505') {
    return fail(`Roll "${payload.student_roll}" is already used in this batch. Try a different roll number, or leave it blank.`, result.code);
  }

  return result;
}

/**
 * Update an existing student — Admin only.
 *
 * @param {string} studentId
 * @param {Partial<{
 *   batch_id: string, full_name: string, nickname: string,
 *   facebook_url: string, department: string, student_roll: string,
 *   avatar_url: string, bio: string,
 * }>} updates
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Student
 */
export async function updateStudent(studentId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateStudent`, null);

  if (!studentId) return fail('studentId is required.');

  const safe = _pick(updates, STUDENT_WRITABLE_FIELDS);
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');
  if (safe.student_roll !== undefined) safe.student_roll = _normalizeRoll(safe.student_roll);

  if (safe.full_name !== undefined && !safe.full_name.trim()) {
    return fail('full_name cannot be blank.');
  }

  const result = await serviceCall(
    () => client.from('students').update(safe).eq('id', studentId).select().single(),
    `${SERVICE}.updateStudent`
  );

  if (!result.success && result.code === '23505') {
    return fail(`Roll "${updates.student_roll}" is already used in this batch. Try a different roll number, or leave it blank.`, result.code);
  }

  return result;
}

/**
 * Delete a student — Admin only. A plain row delete: nothing else in
 * 013's schema references a student as its "one" side (the reverse
 * FK, students.claimed_profile_id -> profiles.id, points the other
 * way and is ON DELETE SET NULL on the *profiles* side), so there's
 * no cascade/restrict wrinkle here the way deleteBatch() below has to
 * account for.
 *
 * @param {string} studentId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
export async function deleteStudent(studentId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteStudent`, null);

  if (!studentId) return fail('studentId is required.');

  return serviceCall(
    () => client.from('students').delete().eq('id', studentId),
    `${SERVICE}.deleteStudent`
  );
}

/**
 * Create a batch — Admin only.
 *
 * Required: label, intake_year (2000-2100, 013's own CHECK).
 *
 * @param {{ label: string, intake_year: number, is_active?: boolean, display_order?: number }} payload
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Batch
 */
export async function createBatch(payload) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.createBatch`, null);

  const required = ['label', 'intake_year'];
  for (const f of required) {
    if (payload?.[f] === undefined || payload?.[f] === null || payload?.[f] === '') {
      return fail(`Missing required field: ${f}.`);
    }
  }

  if (!isInRange(Number(payload.intake_year), 2000, 2100)) {
    return fail('intake_year must be between 2000 and 2100.');
  }

  const safe = _pick(payload, BATCH_WRITABLE_FIELDS);
  safe.intake_year = Number(safe.intake_year);

  return serviceCall(
    () => client.from('batches').insert(safe).select().single(),
    `${SERVICE}.createBatch`
  );
}

/**
 * Update an existing batch — Admin only.
 *
 * @param {string} batchId
 * @param {Partial<{ label: string, intake_year: number, is_active: boolean, display_order: number }>} updates
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Batch
 */
export async function updateBatch(batchId, updates) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateBatch`, null);

  if (!batchId) return fail('batchId is required.');

  const safe = _pick(updates, BATCH_WRITABLE_FIELDS);
  if (!Object.keys(safe).length) return fail('No valid update fields provided.');

  if (safe.intake_year !== undefined) {
    safe.intake_year = Number(safe.intake_year);
    if (!isInRange(safe.intake_year, 2000, 2100)) {
      return fail('intake_year must be between 2000 and 2100.');
    }
  }
  if (safe.label !== undefined && !safe.label.trim()) {
    return fail('label cannot be blank.');
  }

  return serviceCall(
    () => client.from('batches').update(safe).eq('id', batchId).select().single(),
    `${SERVICE}.updateBatch`
  );
}

/**
 * Delete a batch — Admin only.
 *
 * students.batch_id -> batches.id is ON DELETE RESTRICT (013's own
 * schema), unlike subjects.semester_id's CASCADE: a batch that still
 * has students physically cannot be deleted while they exist.
 * BatchesPanel.js's own delete-confirmation flow already warns the
 * admin with a live student count before this is ever called
 * (mirroring SubjectsPanel.js's onCountResourcesForSubject
 * precedent) — the translation below is the server-side safety net
 * for the race that check can't fully close (another admin adds a
 * student between that dialog opening and "Delete" being clicked), so
 * the failure the admin sees is always a plain-English sentence,
 * never a raw Postgres constraint message.
 *
 * @param {string} batchId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>}
 */
export async function deleteBatch(batchId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteBatch`, null);

  if (!batchId) return fail('batchId is required.');

  const result = await serviceCall(
    () => client.from('batches').delete().eq('id', batchId),
    `${SERVICE}.deleteBatch`
  );

  if (!result.success && result.code === '23503') {
    return fail('This batch still has students in it. Move or delete its students before deleting the batch.', result.code);
  }

  return result;
}

// ═══════════════════════════════════════════════════════════════════
// PROFILE ONBOARDING — Sprint 2 Phase 4, reshaped by pre-launch fixes
// #3 (admin approval) and #3b (student-submitted profiles)
// ═══════════════════════════════════════════════════════════════════
// getBatches()/getStudents() and every ADMIN CRUD function above
// remain completely unchanged — see this file's header for why.
// updateMyStudentAvatar()/getMyClaimedStudent()/adminRemoveClaim()
// below are also unchanged from Sprint 2 Phase 4 — none of the three
// has anything to do with HOW a profile gets approved, only with an
// already-approved one, so an existing claimed student's behaviour is
// byte-for-byte what it was. What changed is everything ELSE here:
// submitStudentProfileRequest()/getMyProfileRequest()/
// getClaimRequests()/approveClaimRequest()/rejectClaimRequest() — see
// each function's own doc comment, and
// database/migrations/021_student_profile_requests.sql, for the
// submitted-profile workflow this implements.

/**
 * Resolves a claim_requests_with_context row's submitted photo path
 * (021) into a usable URL, so the Admin review UI and the student's
 * own status view can show the submitted photo without either of them
 * knowing a Storage bucket exists. Same shape/reasoning as
 * _flattenBatch() above: getPublicUrl() does no network call, just URL
 * construction from an already-cached client (storage.service.js's own
 * doc comment), so this is async purely for that resolution.
 *
 * The submitted photo is NOT the student's official avatar — it lives
 * on the request until approval copies it onto students.avatar_path
 * (021, Section 5) — which is exactly why it is exposed here under its
 * own `submitted_avatar_url` key rather than being folded into the
 * `avatar_url` name every official-row read uses.
 *
 * @param {object|null} row
 * @returns {Promise<object|null>}
 */
async function _flattenRequest(row) {
  if (!row) return row;
  return {
    ...row,
    submitted_avatar_url: row.submitted_avatar_path
      ? await getPublicUrl(STUDENT_AVATARS_BUCKET, row.submitted_avatar_path)
      : null,
  };
}

/**
 * Submit the signed-in caller's OWN student profile for admin review —
 * pre-launch fix #3b, replacing submitClaimRequest() (which named an
 * existing directory row; its RPC now unconditionally raises, see
 * database/migrations/021_student_profile_requests.sql, Section 3).
 *
 * A thin wrapper around the submit_student_profile_request() RPC, which
 * already raises an already-friendly message for every failure case
 * (not signed in, blank name, missing/unknown batch, already approved,
 * already has a pending request, a photo path that isn't the caller's)
 * — so this wrapper does no extra translation beyond one local
 * required-field guard, the same shape every other RPC wrapper in this
 * file uses.
 *
 * Writes nothing to `students` and never sets claimed_profile_id: it
 * only creates a PENDING row holding the submitted values. The photo,
 * if any, must already be uploaded (storage.service.js#
 * uploadStudentAvatar(), into the caller's own auth.uid() folder) and
 * is passed here as a plain Storage path — the same "storage.service
 * uploads the file, the table-owning service writes the path"
 * split updateMyStudentAvatar() below already uses. The RPC rejects a
 * path outside the caller's own folder, so a tampered client cannot
 * attach someone else's photo to its application.
 *
 * NO EMAIL IS SENT. The RPC derives submitted_email from the caller's
 * authenticated identity (auth.users, falling back to the JWT claim),
 * because that field is what an admin verifies the applicant against —
 * a value this layer passed in would be a value the applicant chose.
 * The Account Email shown in the submission form is therefore display
 * only; it is never the source of what gets stored.
 *
 * @param {{
 *   full_name: string,
 *   student_roll?: string|null,
 *   batch_id: string,
 *   department?: string|null,
 *   avatar_path?: string|null,
 *   nickname?: string|null,
 *   bio?: string|null,
 * }} payload
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: ProfileRequest
 */
export async function submitStudentProfileRequest(payload = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.submitStudentProfileRequest`, null);

  const fullName = (payload.full_name ?? '').trim();
  if (!fullName) return fail('Your full name is required.');
  if (!payload.batch_id) return fail('Please choose your batch.');

  return serviceCall(
    () => client.rpc('submit_student_profile_request', {
      p_full_name: fullName,
      // _normalizeRoll() is reused rather than re-implemented so a
      // blank roll reaches Postgres the same way it does through
      // createStudent()/updateStudent() above — see that helper's own
      // doc comment for why '' must never be sent.
      p_student_roll: _normalizeRoll(payload.student_roll) ?? null,
      p_batch_id: payload.batch_id,
      p_department: (payload.department ?? '').trim() || null,
      p_avatar_path: payload.avatar_path || null,
      // 023_student_request_nickname_bio.sql — same "trim, blank
      // becomes null" treatment as p_department immediately above.
      p_nickname: (payload.nickname ?? '').trim() || null,
      p_bio: (payload.bio ?? '').trim() || null,
    }),
    `${SERVICE}.submitStudentProfileRequest`
  );
}

/**
 * The signed-in caller's own most recent profile request, if any,
 * joined through claim_requests_with_context (021) so one row carries
 * everything a status view needs: what they submitted, which batch,
 * the rejection reason if it was declined, and the submitted photo's
 * URL (added by _flattenRequest() above). Only ever the latest one: if
 * an earlier request was rejected and they submitted a fresh one
 * afterward, that fresh one is what this returns — same "the newest
 * row is the one that matters" choice getMyClaimedStudent() below
 * makes for a different table.
 *
 * This is the ONE source of truth for request status across the whole
 * app (this phase's own §12): the Students page, the Account page and
 * the access gate all read the same row through this function rather
 * than each deriving a state of their own.
 *
 * `ok(null)` (not a failure) for a signed-out caller or one who has
 * never submitted a request — same shape getMyClaimedStudent() below
 * already uses for "no claim", for the same reason: this is a normal
 * state, not an error.
 *
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: ProfileRequest | null
 */
export async function getMyProfileRequest() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getMyProfileRequest`, null);

  const { data: { user } } = await client.auth.getUser();
  if (!user) return ok(null);

  const result = await serviceCall(
    () => client
      .from('claim_requests_with_context')
      .select('*')
      .eq('requester_profile_id', user.id)
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle(),
    `${SERVICE}.getMyProfileRequest`
  );
  if (!result.success) return result;
  return ok(await _flattenRequest(result.data));
}

/**
 * Every profile request, newest first, joined the same way
 * getMyProfileRequest() above is — Admin/Super Admin only, for the
 * Admin Student Manager's "Requests" tab review queue
 * (components/dashboard/ClaimRequestsPanel.js). Fetches every status,
 * not just 'pending': the panel itself separates the actionable
 * (pending) rows from a read-only recent-history section, the same
 * "one fetch, the component decides how to group it" shape
 * getStudents()/getBatches() already hand AdminStudentsPage.js's
 * other two tabs.
 *
 * Every row goes through _flattenRequest() above, so the review UI
 * gets a ready-to-render `submitted_avatar_url` and never has to know
 * the submitted photo is a Storage path — the admin must be able to
 * inspect the submitted information, photo included, BEFORE approving
 * (this phase's own §9).
 *
 * Relies entirely on claim_requests_select's is_admin() branch (020)
 * — there is no separate admin-only RPC for reading, unlike every
 * write in this feature, since a plain SELECT needs no business-logic
 * guard beyond "is this caller allowed to see this row at all",
 * which RLS already answers.
 *
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: ProfileRequest[]
 */
export async function getClaimRequests() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getClaimRequests`, null);

  const result = await serviceCall(
    () => client.from('claim_requests_with_context').select('*').order('created_at', { ascending: false }),
    `${SERVICE}.getClaimRequests`
  );
  if (!result.success) return result;
  return ok(await Promise.all((result.data || []).map(_flattenRequest)));
}

/**
 * Approve a pending profile request — Admin/Super Admin only. A thin
 * wrapper around the approve_claim_request() RPC (same name/signature
 * it has always had; its body was widened by 021) which, in ONE
 * transaction, creates the official `students` row from the submitted
 * data — or links an existing row with the same batch + roll rather
 * than duplicating it — then sets claimed_profile_id/claimed_at and
 * marks the request approved. This wrapper does no extra translation,
 * same shape every other RPC wrapper in this file uses.
 *
 * This is the only path in the entire application that turns a
 * submitted profile into official directory data, and the only one
 * that grants member access as a result.
 *
 * @param {string} requestId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: ProfileRequest
 */
export async function approveClaimRequest(requestId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.approveClaimRequest`, null);

  if (!requestId) return fail('requestId is required.');

  return serviceCall(
    () => client.rpc('approve_claim_request', { p_request_id: requestId }),
    `${SERVICE}.approveClaimRequest`
  );
}

/**
 * Reject a pending profile request — Admin/Super Admin only. `reason`
 * is optional and is stored on the request so the student can see WHY
 * (this phase's own §7/§12). Rejecting creates no student record,
 * claims nothing, and grants no member access — only the request row's
 * own status/reviewed_by/reviewed_at/rejection_reason change (020's
 * reject_claim_request(), unchanged by 021). The requester stays
 * unclaimed and may submit a fresh request, since the one-pending-
 * per-requester index only ever counted PENDING rows.
 *
 * @param {string} requestId
 * @param {string|null} [reason]
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: ProfileRequest
 */
export async function rejectClaimRequest(requestId, reason = null) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.rejectClaimRequest`, null);

  if (!requestId) return fail('requestId is required.');

  return serviceCall(
    () => client.rpc('reject_claim_request', { p_request_id: requestId, p_reason: reason || null }),
    `${SERVICE}.rejectClaimRequest`
  );
}

/**
 * FINAL PRE-LAUNCH FIX — Student Profile Photo Upload. Set (or, with
 * `null`, clear) the avatar_path on the signed-in caller's OWN claimed
 * students row. A thin wrapper around the update_own_student_avatar()
 * Postgres RPC (018) — same shape submitStudentProfileRequest() above
 * uses for its own RPC: that function already raises an
 * already-friendly message for both failure cases (not signed in,
 * caller hasn't claimed any row yet), so this wrapper does no extra
 * translation.
 *
 * Storage-only concerns — uploading the new file, and deleting
 * whatever this replaces or removes — are the caller's job (the
 * Account page's avatar widget), via storage.service.js#
 * uploadStudentAvatar()/deleteFile(); this function only ever writes
 * the path onto the row, the same "table-owning service writes the
 * row, storage.service uploads/deletes the file" split every other
 * upload flow in this project already uses.
 *
 * Returns the row flattened through the same _flattenBatch() every
 * other read here uses, so the Account page can swap its claimed-
 * profile state in directly, with an already-resolved avatar_url, and
 * no second getMyClaimedStudent() round trip.
 *
 * @param {string|null} avatarPath - a `student-avatars` Storage path (from uploadStudentAvatar()), or null to remove the photo
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Student
 */
export async function updateMyStudentAvatar(avatarPath) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.updateMyStudentAvatar`, null);

  const result = await serviceCall(
    () => client.rpc('update_own_student_avatar', { p_avatar_path: avatarPath || null }),
    `${SERVICE}.updateMyStudentAvatar`
  );
  if (!result.success) return result;
  return ok(await _flattenBatch(result.data));
}

/**
 * The signed-in caller's own claimed directory entry, if any. Used by
 * the Account page's claimed-profile section, and by
 * StudentsPage.js to know — regardless of the activeOnly filter
 * getStudents() applies by default, and independently of whichever
 * page of results happens to already be in memory — whether the
 * caller already has a claim anywhere, so it can hide the Claim
 * action on every other row once they do.
 *
 * `ok(null)` (not a failure) for a signed-out caller or a signed-in
 * caller with no claim — "no claimed profile" is a normal state, not
 * an error, the same shape
 * user.service.js#getCurrentUserProfile() already returns for "no
 * session".
 *
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Student | null (flattened with batch_label/batch_intake_year, same shape getStudents() rows have)
 */
export async function getMyClaimedStudent() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getMyClaimedStudent`, null);

  const { data: { user } } = await client.auth.getUser();
  if (!user) return ok(null);

  const result = await serviceCall(
    () => client.from('students').select(`*, ${BATCH_EMBED}`).eq('claimed_profile_id', user.id).maybeSingle(),
    `${SERVICE}.getMyClaimedStudent`
  );
  if (!result.success) return result;
  return ok(result.data ? await _flattenBatch(result.data) : null);
}

/**
 * Remove a claim from a student directory entry — Admin only. Clears
 * claimed_profile_id and claimed_at together. 014's own
 * students_claimed_at_requires_claim CHECK is one-directional (it
 * only requires claimed_at whenever claimed_profile_id is set — see
 * that constraint's own comment for why, involving the FK's ON DELETE
 * SET NULL behavior) and would not by itself reject leaving a stale
 * claimed_at behind here; clearing both anyway is this function's own
 * choice, not one the database forces, because unlike that FK path
 * this is a deliberate admin action, and a leftover claimed_at with
 * no claimed_profile_id would be confusing to leave lying around on
 * purpose. A plain .update() through the existing
 * students_update_admin RLS policy (013) — unlike claiming itself,
 * this needs no RPC, the same policy updateStudent() above already
 * goes through.
 *
 * @param {string} studentId
 * @returns {Promise<import('./core/apiClient.js').ServiceResponse>} data: Student
 */
export async function adminRemoveClaim(studentId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.adminRemoveClaim`, null);

  if (!studentId) return fail('studentId is required.');

  return serviceCall(
    () => client
      .from('students')
      .update({ claimed_profile_id: null, claimed_at: null })
      .eq('id', studentId)
      .select()
      .single(),
    `${SERVICE}.adminRemoveClaim`
  );
}

// ─────────────────────────────────────────────────────────────────
// HEADCOUNT
// ─────────────────────────────────────────────────────────────────

/**
 * getStudentCount() — the authoritative number of official student records.
 *
 * An exact `COUNT` on `students.id` (a head request: no rows are
 * transferred). It deliberately does NOT derive the number from
 * getStudents(): that read embeds `batches!inner(...)` for display, which
 * is the right shape for showing a student but the wrong basis for a
 * headcount (the embed is a join, and the list is only what that join and
 * the caller's filters returned). The homepage "Students" stat and the
 * Management Center "Total Students" card both use this one function, so
 * they always show the same database count.
 *
 * `students` is publicly readable (013_students_batches.sql), so this works
 * for signed-out visitors too. Returns `ok(null)` when Supabase is not
 * configured (callers show "—", not a made-up 0) and `fail(...)` when the
 * database errors or does not return a count.
 *
 * @returns {Promise<import('./core/apiClient.js').ServiceResult<number|null>>}
 */
export async function getStudentCount() {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getStudentCount`, null);

  // serviceCall() unwraps `data`; a head-count request has no rows, so the
  // count is handed over as `data`.
  const result = await serviceCall(async () => {
    const { count, error } = await client.from('students').select('id', { count: 'exact', head: true });
    return { data: count, error };
  }, `${SERVICE}.getStudentCount`);

  if (!result.success) return result;
  if (!Number.isInteger(result.data) || result.data < 0) {
    return fail('The student count was not returned by the database.');
  }
  return ok(result.data);
}

export default {
  getBatches, getStudents, getStudentCount,
  createStudent, updateStudent, deleteStudent,
  createBatch, updateBatch, deleteBatch,
  updateMyStudentAvatar, getMyClaimedStudent, adminRemoveClaim,
  submitStudentProfileRequest, getMyProfileRequest, getClaimRequests,
  approveClaimRequest, rejectClaimRequest,
};

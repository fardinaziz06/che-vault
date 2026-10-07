-- =============================================================
-- Migration: 023_student_request_nickname_bio.sql
-- ChE Vault — Student self-registration: add Nickname + Bio
-- =============================================================
-- The admin-facing "Add Student" form (components/dashboard/
-- AddStudentDialog.js) has always collected Nickname and Bio.
-- 021_student_profile_requests.sql's own self-submitted profile form
-- deliberately left them out ("directory decoration, not identity
-- evidence" — that migration's Section 2 comment) alongside
-- facebook_url. This migration adds ONLY Nickname and Bio to the
-- self-submitted side, matching the admin form's own treatment of
-- them exactly (optional, free text, no format validation).
-- facebook_url remains out of scope — not requested, and the
-- reasoning for leaving it out (a social link is even further from
-- "identity evidence" than a nickname or a short bio) still applies to
-- it specifically.
--
-- This follows 021's own established shape exactly — a `submitted_*`
-- staging column, an RPC parameter, and one INSERT-branch column in
-- approve_claim_request() — rather than introducing anything new:
--
--   1. student_profile_claim_requests gains submitted_nickname and
--      submitted_bio (nullable TEXT, no CHECK — same treatment as the
--      existing submitted_department).
--   2. submit_student_profile_request() gains two new DEFAULT-valued
--      trailing parameters, p_nickname and p_bio, normalized the same
--      "'' becomes NULL" way every other optional field already is.
--   3. approve_claim_request()'s "create the official row" branch
--      (only reached when no existing students row matches — see that
--      function's own header) now also writes nickname/bio onto the
--      new row. The "claim an existing row" branch is UNTOUCHED: exactly
--      as with every other field, an existing official record is never
--      overwritten by a submission — see that migration's own Section 5
--      header for why, which applies here without any change.
--   4. claim_requests_with_context is rebuilt (DROP + CREATE, not
--      CREATE OR REPLACE — the column list changes) to expose
--      submitted_nickname/submitted_bio, plus display_nickname/
--      display_bio following the exact same COALESCE(submitted, official)
--      pattern display_department already uses, for the admin review
--      card (components/dashboard/ClaimRequestsPanel.js).
--
-- Nothing about WHO can submit, WHO can approve, the RLS on this table
-- (still no INSERT/UPDATE/DELETE policy at all — every write still
-- goes through these SECURITY DEFINER functions), the claimed-student
-- access model, or the Archive/Resource/Vault side of the app changes
-- here. Two new nullable columns and two functions replaced with
-- backward-compatible signatures are the entire footprint.
--
-- Prerequisites: 021_student_profile_requests.sql (this migration
-- assumes its exact table/function/view shape and only extends it).
--
-- Run order: execute once via the Supabase SQL Editor, after 021 (and
-- therefore after 022, which this project's migrations directory also
-- already contains, though the two are unrelated). Safe to re-run:
-- every statement is idempotent (ADD COLUMN IF NOT EXISTS, DROP
-- FUNCTION/VIEW IF EXISTS + CREATE).
-- =============================================================


-- ─── 1. submitted_nickname / submitted_bio — the new staged fields ─
-- Same nullable-TEXT-no-CHECK treatment as the existing
-- submitted_department immediately above these in 021 — nickname/bio
-- are decoration, not something to validate the shape of.

ALTER TABLE student_profile_claim_requests
  ADD COLUMN IF NOT EXISTS submitted_nickname TEXT,
  ADD COLUMN IF NOT EXISTS submitted_bio      TEXT;

COMMENT ON COLUMN student_profile_claim_requests.submitted_nickname IS
  'Nickname as submitted by the requester (023 — previously excluded '
  'by 021 as "directory decoration, not identity evidence"; added back '
  'in to match the admin Add Student form). Copied onto '
  'students.nickname only by approve_claim_request(), and only when '
  'that approval creates a brand-new official row — never when it '
  'links to one that already exists.';
COMMENT ON COLUMN student_profile_claim_requests.submitted_bio IS
  'Bio as submitted by the requester (023 — same treatment/history as '
  'submitted_nickname immediately above). Copied onto students.bio '
  'only by approve_claim_request(), and only on the create-new-row '
  'path.';


-- ─── 2. submit_student_profile_request() — two new optional params ─
-- DROP first: adding parameters changes the function's argument-type
-- signature, so CREATE OR REPLACE would leave 021's original 5-argument
-- version callable alongside this new 7-argument one rather than
-- replacing it — the exact hazard 021's own Section 4 already
-- explains (and defended against, for the same reason) when it dropped
-- the six-argument form that preceded IT. Both versions being reachable
-- would be at best confusing and at worst let a stale client keep
-- calling a version that silently ignores nickname/bio.

DROP FUNCTION IF EXISTS submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT);

CREATE OR REPLACE FUNCTION submit_student_profile_request(
  p_full_name    TEXT,
  p_student_roll TEXT DEFAULT NULL,
  p_batch_id     UUID DEFAULT NULL,
  p_department   TEXT DEFAULT NULL,
  p_avatar_path  TEXT DEFAULT NULL,
  p_nickname     TEXT DEFAULT NULL,
  p_bio          TEXT DEFAULT NULL
)
RETURNS student_profile_claim_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID;
  v_name       TEXT;
  v_roll       TEXT;
  v_department TEXT;
  v_nickname   TEXT;
  v_bio        TEXT;
  v_email      TEXT;
  v_avatar     TEXT;
  v_match_id   UUID;
  v_row        student_profile_claim_requests;
  v_jwt_email  TEXT;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'You need to sign in before submitting a profile.' USING ERRCODE = '42501';
  END IF;

  -- Same "'' becomes NULL" normalization as every other optional field
  -- here — unchanged for the five pre-existing parameters, extended to
  -- the two new ones.
  v_name       := btrim(COALESCE(p_full_name, ''));
  v_roll       := NULLIF(btrim(COALESCE(p_student_roll, '')), '');
  v_department := NULLIF(btrim(COALESCE(p_department, '')), '');
  v_avatar     := NULLIF(btrim(COALESCE(p_avatar_path, '')), '');
  v_nickname   := NULLIF(btrim(COALESCE(p_nickname, '')), '');
  v_bio        := NULLIF(btrim(COALESCE(p_bio, '')), '');

  BEGIN
    SELECT u.email::TEXT INTO v_email FROM auth.users u WHERE u.id = v_uid;
  EXCEPTION
    WHEN insufficient_privilege OR undefined_table OR undefined_object THEN
      v_email := NULL;
  END;

  IF v_email IS NULL OR btrim(v_email) = '' THEN
    v_jwt_email := auth.jwt() ->> 'email';
    v_email := NULLIF(btrim(COALESCE(v_jwt_email, '')), '');
  ELSE
    v_email := btrim(v_email);
  END IF;

  IF v_name = '' THEN
    RAISE EXCEPTION 'Your full name is required.' USING ERRCODE = '22004';
  END IF;

  IF p_batch_id IS NULL THEN
    RAISE EXCEPTION 'Please choose your batch.' USING ERRCODE = '22004';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM batches WHERE id = p_batch_id) THEN
    RAISE EXCEPTION 'That batch no longer exists. Please pick another one.' USING ERRCODE = 'P0002';
  END IF;

  IF v_avatar IS NOT NULL AND NOT is_own_student_avatar_path(v_avatar, v_uid) THEN
    RAISE EXCEPTION 'That photo could not be verified as yours. Please upload it again.' USING ERRCODE = '42501';
  END IF;

  IF is_claimed_student() THEN
    RAISE EXCEPTION 'You already have an approved student profile.' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1 FROM student_profile_claim_requests
    WHERE requester_profile_id = v_uid AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'You already have a profile request awaiting review.' USING ERRCODE = '23505';
  END IF;

  IF v_roll IS NOT NULL THEN
    SELECT id INTO v_match_id
    FROM students
    WHERE batch_id = p_batch_id AND btrim(student_roll) = v_roll
    LIMIT 1;
  END IF;

  BEGIN
    INSERT INTO student_profile_claim_requests (
      requester_profile_id, student_id, status,
      submitted_full_name, submitted_student_roll, submitted_batch_id,
      submitted_department, submitted_email, submitted_avatar_path,
      submitted_nickname, submitted_bio
    )
    VALUES (
      v_uid, v_match_id, 'pending',
      v_name, v_roll, p_batch_id,
      v_department, v_email, v_avatar,
      v_nickname, v_bio
    )
    RETURNING * INTO v_row;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'You already have a profile request awaiting review.' USING ERRCODE = '23505';
    WHEN foreign_key_violation THEN
      RAISE EXCEPTION 'Your account profile could not be found. Please contact an admin.' USING ERRCODE = '23503';
  END;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT) IS
  'Pre-launch fix #3b, extended by 023 (+ nickname/bio). SECURITY '
  'DEFINER — lets any signed-in, unclaimed caller submit ONE pending '
  'profile application for admin review. Never writes to `students` '
  'and never sets claimed_profile_id. Takes no email argument (derived '
  'from the authenticated identity) and rejects an avatar path outside '
  'the caller''s own Storage folder. Called from '
  'services/students.service.js#submitStudentProfileRequest().';


-- ─── 3. approve_claim_request() — copy nickname/bio on the
-- ─── create-new-row path only ──────────────────────────────────────
-- Identical to 021's version in every other respect (same guards, same
-- FOR UPDATE lock, same duplicate re-check, same "claim an existing row
-- touches only claimed_profile_id/claimed_at" rule below this INSERT).
-- The only change is two more columns in the one INSERT that creates a
-- brand-new official row.

CREATE OR REPLACE FUNCTION approve_claim_request(p_request_id UUID)
RETURNS student_profile_claim_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request    student_profile_claim_requests;
  v_student_id UUID;
  v_batch_id   UUID;
  v_updated    UUID;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'A request is required.' USING ERRCODE = '22004';
  END IF;

  SELECT * INTO v_request
  FROM student_profile_claim_requests
  WHERE id = p_request_id
  FOR UPDATE;

  IF v_request.id IS NULL THEN
    RAISE EXCEPTION 'That request no longer exists.' USING ERRCODE = 'P0002';
  END IF;

  IF v_request.status <> 'pending' THEN
    RAISE EXCEPTION 'This request has already been reviewed.' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (SELECT 1 FROM students WHERE claimed_profile_id = v_request.requester_profile_id) THEN
    RAISE EXCEPTION 'This requester already has a claimed student profile — reject this request instead.' USING ERRCODE = '23505';
  END IF;

  v_student_id := v_request.student_id;
  v_batch_id   := v_request.submitted_batch_id;

  IF v_student_id IS NULL
     AND v_batch_id IS NOT NULL
     AND v_request.submitted_student_roll IS NOT NULL THEN
    SELECT id INTO v_student_id
    FROM students
    WHERE batch_id = v_batch_id
      AND btrim(student_roll) = btrim(v_request.submitted_student_roll)
    LIMIT 1;
  END IF;

  IF v_student_id IS NULL THEN
    -- ── Create the official row from the verified submitted data ──
    IF v_request.submitted_full_name IS NULL THEN
      RAISE EXCEPTION 'This request has no submitted profile to approve.' USING ERRCODE = '22004';
    END IF;

    IF v_batch_id IS NULL THEN
      RAISE EXCEPTION 'The batch on this request no longer exists. Reject it and ask the student to resubmit.' USING ERRCODE = 'P0002';
    END IF;

    IF v_request.submitted_avatar_path IS NOT NULL
       AND NOT is_own_student_avatar_path(v_request.submitted_avatar_path, v_request.requester_profile_id) THEN
      RAISE EXCEPTION 'The photo on this request does not belong to the requester — reject it and ask them to resubmit.' USING ERRCODE = '42501';
    END IF;

    BEGIN
      INSERT INTO students (
        batch_id, full_name, student_roll, department, avatar_path,
        nickname, bio,
        claimed_profile_id, claimed_at
      )
      VALUES (
        v_batch_id,
        v_request.submitted_full_name,
        v_request.submitted_student_roll,
        v_request.submitted_department,
        v_request.submitted_avatar_path,
        v_request.submitted_nickname,
        v_request.submitted_bio,
        v_request.requester_profile_id,
        now()
      )
      RETURNING id INTO v_student_id;
    EXCEPTION
      WHEN unique_violation THEN
        RAISE EXCEPTION 'That roll number is already used in this batch, or this requester already claims another profile. Refresh and review this request again.' USING ERRCODE = '23505';
    END;
  ELSE
    -- ── Claim an existing official row — and ONLY claim it ──
    -- UNCHANGED by this migration: nickname/bio (like every other
    -- descriptive column) are never written here. See 021's own
    -- Section 5 header for why an existing record is never overwritten
    -- by a submission.
    IF EXISTS (SELECT 1 FROM students WHERE id = v_student_id AND claimed_profile_id IS NOT NULL) THEN
      RAISE EXCEPTION 'That directory record is already claimed by another account — reject this request instead.' USING ERRCODE = '23505';
    END IF;

    BEGIN
      UPDATE students
      SET claimed_profile_id = v_request.requester_profile_id,
          claimed_at   = now()
      WHERE id = v_student_id
        AND claimed_profile_id IS NULL
      RETURNING id INTO v_updated;
    EXCEPTION
      WHEN unique_violation THEN
        RAISE EXCEPTION 'This requester already claims another profile. Refresh and review this request again.' USING ERRCODE = '23505';
    END;

    IF v_updated IS NULL THEN
      RAISE EXCEPTION 'That directory record was just claimed by someone else — reject this request instead.' USING ERRCODE = '23505';
    END IF;
  END IF;

  UPDATE student_profile_claim_requests
  SET status      = 'approved',
      student_id  = v_student_id,
      reviewed_by = auth.uid(),
      reviewed_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_request;

  RETURN v_request;
END;
$$;

COMMENT ON FUNCTION approve_claim_request(UUID) IS
  'Pre-launch fix #3/#3b, extended by 023 (+ nickname/bio on the '
  'create-new-row path). Admin/Super Admin only (internal is_admin() '
  'check). Creates the official students row from the submitted data '
  'when none exists; when the submission matches an existing row, '
  'claims that row WITHOUT overwriting any of its columns. Sets '
  'claimed_profile_id/claimed_at and marks the request approved — all '
  'in one transaction. Called from '
  'services/students.service.js#approveClaimRequest().';


-- ─── 4. claim_requests_with_context — rebuilt for the two new columns
-- DROP + CREATE, not CREATE OR REPLACE — same reason 021 itself used
-- DROP + CREATE for this view (Section 6 there): the column list
-- changes. Every column 021's version exposed is still here, unchanged
-- in name and meaning, so nothing already reading this view breaks.

DROP VIEW IF EXISTS claim_requests_with_context;

CREATE VIEW claim_requests_with_context
WITH (security_invoker = on)
AS
SELECT
  cr.id,
  cr.requester_profile_id,
  requester.display_name                                   AS requester_display_name,

  cr.student_id,
  s.full_name                                              AS student_full_name,
  s.student_roll                                           AS student_roll,
  s.department                                             AS student_department,
  sb.label                                                 AS student_batch_label,
  s.claimed_profile_id                                     AS student_currently_claimed_by,

  cr.submitted_full_name,
  cr.submitted_student_roll,
  cr.submitted_batch_id,
  b.label                                                  AS submitted_batch_label,
  b.intake_year                                            AS submitted_batch_intake_year,
  cr.submitted_department,
  cr.submitted_email,
  cr.submitted_avatar_path,
  cr.submitted_nickname,
  cr.submitted_bio,

  COALESCE(cr.submitted_full_name, s.full_name)            AS display_full_name,
  COALESCE(cr.submitted_student_roll, s.student_roll)      AS display_student_roll,
  COALESCE(b.label, sb.label)                              AS display_batch_label,
  COALESCE(cr.submitted_department, s.department)          AS display_department,
  -- New in 023, same COALESCE(submitted, official) shape as the four
  -- display_* columns immediately above — see this migration's own
  -- header.
  COALESCE(cr.submitted_nickname, s.nickname)              AS display_nickname,
  COALESCE(cr.submitted_bio, s.bio)                        AS display_bio,

  (cr.student_id IS NOT NULL AND cr.submitted_full_name IS NOT NULL) AS matches_existing_student,

  cr.status,
  cr.reviewed_by,
  reviewer.display_name                                    AS reviewer_display_name,
  cr.reviewed_at,
  cr.rejection_reason,
  cr.created_at,
  cr.updated_at
FROM student_profile_claim_requests cr
JOIN      profiles requester ON requester.id = cr.requester_profile_id
LEFT JOIN students s         ON s.id  = cr.student_id
LEFT JOIN batches  sb        ON sb.id = s.batch_id
LEFT JOIN batches  b         ON b.id  = cr.submitted_batch_id
LEFT JOIN profiles reviewer  ON reviewer.id = cr.reviewed_by;

COMMENT ON VIEW claim_requests_with_context IS
  'Pre-launch fix #3/#3b, extended by 023 (+ submitted_nickname/'
  'submitted_bio/display_nickname/display_bio). Read-only, '
  'security_invoker = on (load-bearing — see 021''s Section 6). Used by '
  'services/students.service.js#getClaimRequests() (admin review '
  'queue) and #getMyProfileRequest() (the requester''s own status). '
  'RLS on the underlying table (claim_requests_select, 020) is what '
  'scopes each caller to the rows they may see.';


-- ─── Verify (informational — safe to run) ─────────────────────────
--
-- SELECT column_name FROM information_schema.columns
-- WHERE table_name = 'student_profile_claim_requests'
--   AND column_name IN ('submitted_nickname', 'submitted_bio');
-- -- Expect both rows present.
--
-- SELECT proname, pg_get_function_identity_arguments(oid)
-- FROM pg_proc WHERE proname = 'submit_student_profile_request';
-- -- Expect EXACTLY ONE row, with seven arguments (ending in
-- -- "p_nickname text DEFAULT NULL::text, p_bio text DEFAULT NULL::text").
-- -- Two rows would mean the pre-023 five-argument version survived.
--
-- -- As a signed-in, unclaimed user:
-- -- SELECT submit_student_profile_request('Test Student', '1904029', '<batch id>', 'Chemical Engineering', NULL, 'Testy', 'Loves distillation columns.');
-- -- SELECT submitted_nickname, submitted_bio FROM student_profile_claim_requests ORDER BY created_at DESC LIMIT 1;
-- -- Expect: 'Testy', 'Loves distillation columns.'
--
-- -- As an admin, approving a request with no existing match:
-- -- SELECT approve_claim_request('<that request id>');
-- -- SELECT nickname, bio FROM students WHERE full_name = 'Test Student';
-- -- Expect: 'Testy', 'Loves distillation columns.' — copied onto the new official row.
--
-- -- Existing-row match is still never overwritten: approve a request
-- -- whose submitted (batch, roll) matches an official row that already
-- -- has its own nickname/bio, then:
-- -- SELECT nickname, bio FROM students WHERE id = '<that student id>';
-- -- Expect: UNCHANGED from before approval.


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP VIEW IF EXISTS claim_requests_with_context;
-- -- (recreate 021's version, without submitted_nickname/submitted_bio/
-- --  display_nickname/display_bio)
--
-- DROP FUNCTION IF EXISTS approve_claim_request(UUID);
-- -- (recreate 021's version — the INSERT without nickname/bio)
--
-- DROP FUNCTION IF EXISTS submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT, TEXT, TEXT);
-- CREATE OR REPLACE FUNCTION submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT)
-- -- (021's original 5-argument body)
--
-- ALTER TABLE student_profile_claim_requests
--   DROP COLUMN IF EXISTS submitted_nickname,
--   DROP COLUMN IF EXISTS submitted_bio;
--
-- =============================================================
-- End of migration 023_student_request_nickname_bio.sql
-- =============================================================

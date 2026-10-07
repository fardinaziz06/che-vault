-- =============================================================
-- Migration: 021_student_profile_requests.sql
-- ChE Vault — Pre-launch fix #3b: Student-Submitted Profile Onboarding
-- =============================================================
-- 020_student_profile_claim_requests.sql made claiming admin-approved,
-- but kept the OLD shape of the thing being requested: a student had
-- to find an EXISTING `students` row and ask for it
-- (student_profile_claim_requests.student_id NOT NULL). This migration
-- changes WHAT a request is, not how it is reviewed:
--
--   BEFORE:  pick an official students row  -> request it -> admin approves
--   AFTER:   submit YOUR OWN profile data   -> admin verifies -> admin
--            approves -> the official students row is created (or, for a
--            roll that already exists, linked) AND claimed, atomically
--
--   AUTH USER -> PROFILE REQUEST -> PENDING -> APPROVE -> OFFICIAL
--   STUDENT PROFILE -> CLAIMED ACCOUNT -> MEMBER ACCESS
--   AUTH USER -> PROFILE REQUEST -> REJECTED -> REMAINS UNCLAIMED
--
-- This MODIFIES 020's architecture rather than duplicating it: the same
-- table, the same "every status write happens inside a SECURITY DEFINER
-- RPC that checks its own caller, and this table has no INSERT/UPDATE/
-- DELETE policy at all" security model, the same review queue, the same
-- one-pending-request-per-requester partial unique index. What changes:
--
--   1. student_id becomes NULLABLE and changes meaning — it is now the
--      RESOLVED official row (the pre-existing row this submission was
--      matched to at submit time, or the row approval created), not a
--      row the student had to pick. Legacy 020 rows, where it is the
--      requested row, keep working unchanged and read identically
--      through the view in Section 6.
--   2. submitted_* columns hold the student's own submitted profile
--      application until an admin approves it. Nothing here is ever
--      written into `students` before approval.
--   3. submit_claim_request() (020) is retired — same "kept defined,
--      always raises" treatment 020 itself gave claim_student_profile()
--      (014), and for the same reason.
--   4. submit_student_profile_request() replaces it — student-facing.
--   5. approve_claim_request() keeps its name/signature (the admin UI,
--      the service wrapper, and the Requests tab all still call it) but
--      its body now CREATES the official row before claiming it when
--      none exists. When the submission MATCHES an existing official
--      row, approval establishes the claim and nothing else: that row's
--      own columns are never overwritten from submitted data. An
--      official record is admin-owned, and a student's application is
--      evidence for granting a claim, not an edit to the directory —
--      letting it rewrite a verified row would hand any applicant a
--      write path into official data that the `students` RLS
--      deliberately denies them. Correcting a real record stays an
--      explicit admin action in the Student Manager.
--      reject_claim_request() is unchanged by this migration and is not
--      redefined here.
--   7. Two inputs are never trusted from the client: the requester's
--      email is derived from their authenticated identity inside the
--      RPC, and a submitted avatar path is rejected unless it lives in
--      the requester's own Storage folder (Section 4a).
--   6. claim_requests_with_context is rebuilt (DROP + CREATE, not CREATE
--      OR REPLACE — the column list changes) so the review UI can show
--      the SUBMITTED profile, plus any pre-existing row it matched.
--
-- BACKWARD COMPATIBILITY — explicitly, because this is the one thing
-- this migration must not get wrong:
--   * students.claimed_profile_id / claimed_at are NOT touched here. No
--     existing approved claim is reset, re-validated, or invalidated.
--     Every already-claimed student keeps their Vault/resource/Archive
--     access exactly as before — is_claimed_student() (019), the
--     function all of that access actually hangs off, is not redefined
--     by this migration either.
--   * No column is dropped or renamed; student_id only loses its NOT
--     NULL, which cannot invalidate a row that already has a value.
--   * Legacy 020 rows (student_id set, every submitted_* NULL) satisfy
--     the new CHECK in Section 2 by construction, so this migration
--     cannot fail against existing data.
--
-- Prerequisites: 007 (profiles, is_admin()), 013 (students, batches,
-- idx_students_claimed_profile_id_unique, UNIQUE(batch_id,
-- student_roll)), 014 (students.claimed_at), 018 (students.avatar_path,
-- the `student-avatars` bucket + its self-service RLS), 019
-- (is_claimed_student()), 020 (student_profile_claim_requests and its
-- RLS/index/trigger). Independent of 003-006/008-012/015-017.
--
-- Run order: execute once against your Supabase project via the SQL
-- editor (Dashboard -> SQL Editor -> New query), after 020. Safe to
-- re-run: every statement is idempotent (ADD COLUMN IF NOT EXISTS,
-- DROP CONSTRAINT IF EXISTS + ADD, CREATE OR REPLACE FUNCTION, DROP
-- VIEW IF EXISTS + CREATE).
-- =============================================================


-- ─── 1. student_id: NOT NULL -> nullable, and a new meaning ──────
-- Was (020): "the students row being requested" — required, because a
-- request could not exist without one. Is now: "the official students
-- row this request RESOLVED to" — NULL while a self-submitted profile
-- is still pending with no pre-existing match, set by
-- submit_student_profile_request() when the submitted roll already
-- belongs to a real row (Section 4's duplicate protection), and set by
-- approve_claim_request() to whichever row approval created or linked
-- (Section 5).
--
-- Dropping NOT NULL is the one schema loosening here, and it cannot
-- affect an existing row: every 020-era row already has a value, and
-- the CHECK added in Section 2 immediately re-tightens the table so a
-- row with NEITHER a student_id NOR a submitted name is still
-- impossible.

ALTER TABLE student_profile_claim_requests
  ALTER COLUMN student_id DROP NOT NULL;

COMMENT ON COLUMN student_profile_claim_requests.student_id IS
  'The official students row (013) this request resolves to, or NULL '
  'while a self-submitted profile has no matching row yet. Set at '
  'submit time when the submitted roll already belongs to a real row '
  '(submit_student_profile_request(), 021 — duplicate protection), and '
  'set by approve_claim_request() to the row approval created or '
  'linked. For legacy 020-era rows it is the row the student picked, '
  'which reads the same way through claim_requests_with_context.';


-- ─── 2. submitted_* — the profile application itself ─────────────
-- The student's OWN submitted information, held here until an admin
-- approves it. Deliberately a small, exact subset of the real
-- `students` columns (013/018) — full name, roll, batch, department,
-- photo — plus the requester's account email, which `profiles` has no
-- column for (007) and an admin genuinely needs to identify who is
-- asking. Nickname/bio/facebook_url are intentionally NOT collected
-- here: they are directory decoration, not identity evidence, and an
-- admin can fill them in on the real row afterward through the
-- existing Student Manager.
--
-- These are a STAGING AREA, never official data: nothing in this
-- migration writes any of them into `students` outside
-- approve_claim_request() (Section 5), which only ever runs for an
-- admin, on a request that is still pending.

ALTER TABLE student_profile_claim_requests
  ADD COLUMN IF NOT EXISTS submitted_full_name    TEXT,
  ADD COLUMN IF NOT EXISTS submitted_student_roll TEXT,
  ADD COLUMN IF NOT EXISTS submitted_batch_id     UUID REFERENCES batches(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS submitted_department   TEXT,
  ADD COLUMN IF NOT EXISTS submitted_email        TEXT,
  ADD COLUMN IF NOT EXISTS submitted_avatar_path  TEXT;

COMMENT ON COLUMN student_profile_claim_requests.submitted_full_name IS
  'Name as submitted by the requester. Copied onto students.full_name '
  'only by approve_claim_request().';
COMMENT ON COLUMN student_profile_claim_requests.submitted_student_roll IS
  'Roll as submitted. Matched against UNIQUE(batch_id, student_roll) '
  '(013) at submit AND approve time — see Sections 4 and 5.';
COMMENT ON COLUMN student_profile_claim_requests.submitted_batch_id IS
  'Batch as submitted. ON DELETE SET NULL rather than RESTRICT so an '
  'admin deleting an empty batch is never blocked by an old rejected '
  'request; approve_claim_request() refuses a pending request whose '
  'batch has since disappeared, with a message saying so, because '
  'students.batch_id is NOT NULL and there would be nothing valid to '
  'create the official row with.';
COMMENT ON COLUMN student_profile_claim_requests.submitted_email IS
  'The requester''s account email at submit time — for admin '
  'verification only. profiles has no email column (007), so this is '
  'the only place the review UI can get it from. DERIVED inside '
  'submit_student_profile_request() from auth.users/auth.jwt(), never '
  'accepted from the caller: it is the field an admin verifies '
  'identity against, so a client-supplied value would let an applicant '
  'present themselves to the reviewer as any address they liked.';
COMMENT ON COLUMN student_profile_claim_requests.submitted_avatar_path IS
  'Path of a photo the requester uploaded into the `student-avatars` '
  'bucket under their own auth.uid() folder (018''s '
  'student_avatars_bucket_insert_own policy already permits this for '
  'any signed-in user, claimed or not — no new bucket, no new policy). '
  'NOT the official avatar: it is copied onto students.avatar_path '
  'only on approval, so a pending or rejected submission never shows '
  'as anybody''s directory photo.';

-- Every row must be *about* something: either a resolved/requested
-- official row (legacy 020 rows, and matched submissions) or a
-- submitted name (new self-submitted profiles). Re-tightens exactly
-- what Section 1's DROP NOT NULL loosened.
ALTER TABLE student_profile_claim_requests
  DROP CONSTRAINT IF EXISTS claim_requests_target_or_submission;
ALTER TABLE student_profile_claim_requests
  ADD CONSTRAINT claim_requests_target_or_submission
  CHECK (student_id IS NOT NULL OR btrim(COALESCE(submitted_full_name, '')) <> '');

-- Same "unknown is NULL, never ''" discipline students_student_roll_not_blank
-- (013) enforces on the real column, for the same reason: a blank
-- string would defeat the roll matching in Sections 4/5, which treats
-- NULL as "no roll given" and anything else as a real identifier.
ALTER TABLE student_profile_claim_requests
  DROP CONSTRAINT IF EXISTS claim_requests_submitted_roll_not_blank;
ALTER TABLE student_profile_claim_requests
  ADD CONSTRAINT claim_requests_submitted_roll_not_blank
  CHECK (submitted_student_roll IS NULL OR btrim(submitted_student_roll) <> '');

ALTER TABLE student_profile_claim_requests
  DROP CONSTRAINT IF EXISTS claim_requests_submitted_name_not_blank;
ALTER TABLE student_profile_claim_requests
  ADD CONSTRAINT claim_requests_submitted_name_not_blank
  CHECK (submitted_full_name IS NULL OR btrim(submitted_full_name) <> '');

COMMENT ON TABLE student_profile_claim_requests IS
  'Pre-launch fix #3/#3b. A student''s submitted profile application, '
  'reviewed by an Admin/Super Admin before any official `students` row '
  'is created or claimed. Every status write goes through '
  'submit_student_profile_request()/approve_claim_request()/'
  'reject_claim_request() — there is still no INSERT/UPDATE/DELETE RLS '
  'policy on this table at all, by design (020''s own RLS section).';

-- Supports the review queue's "has this submitted roll already been
-- used?" lookups and the resubmission history read below.
CREATE INDEX IF NOT EXISTS idx_claim_requests_requester_created
  ON student_profile_claim_requests (requester_profile_id, created_at DESC);


-- ─── 3. submit_claim_request() — retired ─────────────────────────
-- Was (020): "submit a PENDING request naming which EXISTING students
-- row is mine." That entry point no longer exists anywhere in the
-- product — a student submits their own profile instead
-- (Section 4) — so this is retired exactly the way 020 retired
-- claim_student_profile(): kept defined with the same name/signature
-- so nothing referencing it by identity breaks outright, but it can no
-- longer succeed for anyone, admin included.

CREATE OR REPLACE FUNCTION submit_claim_request(p_student_id UUID)
RETURNS student_profile_claim_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Claiming an existing directory row has been retired. Submit your own student profile instead (submit_student_profile_request()) for admin review.' USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION submit_claim_request(UUID) IS
  'RETIRED as of 021_student_profile_requests.sql — always raises now. '
  'Superseded by submit_student_profile_request(). Kept defined (not '
  'dropped) only so the name/signature stays valid for anything that '
  'still references it by identity; nothing in this codebase calls it '
  'anymore.';


-- ─── 4a. is_own_student_avatar_path() — ownership predicate ──────
-- Does this Storage path belong to this user? Mirrors, in SQL, the
-- exact rule 018's own RLS already enforces on writes to the
-- `student-avatars` bucket:
--
--   student_avatars_bucket_insert_own:
--     bucket_id = 'student-avatars'
--     AND (storage.foldername(name))[1] = auth.uid()::text
--
-- WHY THIS IS NEEDED AT ALL. The path is the one part of a submission
-- that is not merely data: it ends up on students.avatar_path at
-- approval and is then served publicly as that student's official
-- directory photo. The upload itself is already constrained — RLS
-- means a caller can only ever write into their own auth.uid()/
-- folder — but the RPC receives a plain string and nothing stops a
-- crafted call from passing a path it did not write, such as another
-- user's folder or the `admin/<student id>/…` prefix
-- storage.service.js#uploadStudentAvatarAdmin() uses. Checking that
-- the first path segment is the caller's own id closes that, using the
-- same rule as the policy so the two cannot drift apart.
--
-- split_part() rather than storage.foldername(): identical result for
-- this path shape ('<uid>/<file>'), with no dependency on the storage
-- schema being reachable from this function's search_path. A path with
-- no '/' at all fails, since split_part() then returns the whole
-- string, which is not a uuid. '..' is rejected outright — Storage
-- object names are literal strings rather than filesystem paths, so it
-- has no traversal meaning, but nothing legitimate produces it either.
--
-- IMMUTABLE and side-effect free, so it is safe to call from both
-- submit (where untrusted input actually arrives) and approve (where
-- it is defence in depth — see Section 5).

CREATE OR REPLACE FUNCTION is_own_student_avatar_path(p_path TEXT, p_uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT p_path IS NOT NULL
     AND p_uid IS NOT NULL
     AND position('..' IN p_path) = 0
     AND split_part(p_path, '/', 1) = p_uid::TEXT
     AND btrim(split_part(p_path, '/', 2)) <> '';
$$;

COMMENT ON FUNCTION is_own_student_avatar_path(TEXT, UUID) IS
  'Internal helper (021). TRUE when the given `student-avatars` path '
  'lies in the given user''s own folder, matching 018''s '
  'student_avatars_bucket_insert_own policy. Used by '
  'submit_student_profile_request() to reject a submitted photo path '
  'the requester does not own, and re-checked by '
  'approve_claim_request() before that path is copied onto an official '
  'students row.';


-- ─── 4. submit_student_profile_request() — student-facing ────────
-- The signed-in caller submits THEIR OWN profile information for admin
-- review. Nothing is written to `students`; one pending row is created
-- here, and that is all this function can do.
--
-- Same shape as every student-facing RPC this project already has
-- (020's own submit_claim_request(), 018's update_own_student_avatar()):
-- SECURITY DEFINER so the INSERT needs no INSERT policy on a table that
-- deliberately has none, guarded by an internal auth.uid() check,
-- search_path pinned to public, friendly pre-checks before the write
-- and a race-safe EXCEPTION handler around it.
--
-- TWO INPUTS ARE NOT TAKEN FROM THE CALLER:
--   * the email — derived from the authenticated identity below, since
--     it is what an admin verifies the applicant against (see the
--     submitted_email column comment in Section 2);
--   * the avatar path — accepted only if it is in the caller's own
--     Storage folder (Section 4a).
-- Everything else here is self-declared by design: a name, roll, batch
-- and department are precisely the claims an administrator exists to
-- check, and nothing this function could do would make them more true.
--
-- DUPLICATE / IDENTITY PROTECTION (this phase's own §6), kept simple
-- and exact rather than fuzzy: if the submitted roll already exists in
-- the submitted batch, this does NOT reject the submission and does
-- NOT create anything — it records the match in student_id so the
-- admin sees "this submission matches an existing directory record"
-- and can verify before approving. Exact match on the trimmed roll
-- within one batch, which is precisely the pair students' own
-- UNIQUE(batch_id, student_roll) (013) already treats as identity —
-- no second, looser notion of "the same student" is invented here.

-- The six-argument form this function briefly had (…, p_email, …) is
-- dropped rather than replaced: p_email is gone, so CREATE OR REPLACE
-- would leave the old signature callable alongside the new one and
-- PostgREST would happily route a caller back to the version that
-- trusted a client-supplied address. Harmless on a project that has
-- never run an earlier copy of this migration; necessary on one that
-- has.
DROP FUNCTION IF EXISTS submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT, TEXT);

CREATE OR REPLACE FUNCTION submit_student_profile_request(
  p_full_name    TEXT,
  p_student_roll TEXT DEFAULT NULL,
  p_batch_id     UUID DEFAULT NULL,
  p_department   TEXT DEFAULT NULL,
  p_avatar_path  TEXT DEFAULT NULL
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

  -- Normalize once, here, so every check below and the stored row all
  -- agree on what was actually submitted — '' becomes NULL for the
  -- optional fields, matching the "unknown is NULL, never ''" rule
  -- Section 2's CHECKs (and 013's own on `students`) enforce.
  v_name       := btrim(COALESCE(p_full_name, ''));
  v_roll       := NULLIF(btrim(COALESCE(p_student_roll, '')), '');
  v_department := NULLIF(btrim(COALESCE(p_department, '')), '');
  v_avatar     := NULLIF(btrim(COALESCE(p_avatar_path, '')), '');

  -- Email: from the authenticated identity, never the argument list.
  -- auth.users is the authoritative record (a JWT can outlive an email
  -- change); auth.jwt() is the fallback for the case where this
  -- function's owner cannot read the auth schema, which would raise
  -- rather than return NULL — hence the handler rather than a plain
  -- COALESCE. If both come back empty the request is still valid: the
  -- review card simply shows no Email row, exactly as it does for any
  -- other field the student left blank.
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

  -- The photo must be one this caller uploaded into their own folder
  -- — see Section 4a for why a path is the one submitted value that
  -- needs checking rather than merely reviewing.
  IF v_avatar IS NOT NULL AND NOT is_own_student_avatar_path(v_avatar, v_uid) THEN
    RAISE EXCEPTION 'That photo could not be verified as yours. Please upload it again.' USING ERRCODE = '42501';
  END IF;

  -- An approved user must not be able to submit another profile
  -- request (this phase's own §6). is_claimed_student() (019) is the
  -- same "is this caller an approved student" definition the resource
  -- RLS itself uses — not a second, parallel one.
  IF is_claimed_student() THEN
    RAISE EXCEPTION 'You already have an approved student profile.' USING ERRCODE = '23505';
  END IF;

  -- One authenticated user, at most one simultaneous PENDING request
  -- (this phase's own §6). The partial unique index
  -- idx_claim_requests_one_pending_per_requester (020) is what actually
  -- guarantees it under a race; this pre-check exists only to turn
  -- that constraint violation into a friendly message first — the same
  -- division of labour 020 documents for its own version.
  IF EXISTS (
    SELECT 1 FROM student_profile_claim_requests
    WHERE requester_profile_id = v_uid AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'You already have a profile request awaiting review.' USING ERRCODE = '23505';
  END IF;

  -- Duplicate protection — record the match, never create or claim
  -- anything here. See this function's own header.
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
      submitted_department, submitted_email, submitted_avatar_path
    )
    VALUES (
      v_uid, v_match_id, 'pending',
      v_name, v_roll, p_batch_id,
      v_department, v_email, v_avatar
    )
    RETURNING * INTO v_row;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'You already have a profile request awaiting review.' USING ERRCODE = '23505';
    WHEN foreign_key_violation THEN
      -- requester_profile_id REFERENCES profiles(id): only reachable if
      -- the caller has no profiles row, which handle_new_user() (007)
      -- is supposed to prevent — same defensive fallback 020 kept.
      RAISE EXCEPTION 'Your account profile could not be found. Please contact an admin.' USING ERRCODE = '23503';
  END;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT) IS
  'Pre-launch fix #3b. SECURITY DEFINER — lets any signed-in, '
  'unclaimed caller submit ONE pending profile application for admin '
  'review. Never writes to `students` and never sets '
  'claimed_profile_id. Takes no email argument (derived from the '
  'authenticated identity) and rejects an avatar path outside the '
  'caller''s own Storage folder. Called from '
  'services/students.service.js#submitStudentProfileRequest().';


-- ─── 5. approve_claim_request() — now creates or links, then claims
-- Same name, same signature, same admin-only guard, same FOR UPDATE
-- lock and same "one transaction, both tables" guarantee as 020's
-- version — the service wrapper, the Requests tab, and this table's
-- own "the RPC is the only correct way a status changes" rule are all
-- unchanged. What is new is the middle: before claiming, approval now
-- has to produce the official row, because for a self-submitted
-- profile there may not be one yet.
--
-- Resolution order, in one transaction:
--   a. request must exist, be locked, and still be pending
--   b. requester must not already claim some other row
--   c. target row =
--        request.student_id            (a match recorded at submit
--                                       time, or a legacy 020 request)
--        else a row that matches the submitted (batch, roll) NOW
--                                      (someone may have added it
--                                       between submit and approve —
--                                       link, never duplicate)
--        else a brand-new row INSERTed from the submitted values
--   d. the target row must be unclaimed
--   e. claimed_profile_id/claimed_at set, request marked approved with
--      reviewer + timestamp, request.student_id pointed at the row
--
-- EXISTING ROWS ARE NEVER OVERWRITTEN. When the target already exists
-- (case c's first two branches), approval sets claimed_profile_id and
-- claimed_at and touches NOTHING else — not the name, roll,
-- department, batch or avatar. The submitted values are evidence that
-- this account belongs to that student, not an edit to the student's
-- official record, which an admin owns and which the `students` RLS
-- gives applicants no write path to. Silently letting an application
-- rewrite a verified row would be that write path by another name:
-- "my roll is 1904029" would become "…and here is the name and photo
-- you will now publish for it." The admin can see both the submission
-- and the existing record on the review card, and edits the real row
-- in the Student Manager if it genuinely needs correcting.
--
-- Only the INSERT branch — where there is no official record yet and
-- the submission is the only thing there is to build one from — writes
-- submitted values into `students`.
--
-- "Do NOT automatically write the student's submitted values into the
-- official students table before approval" (this phase's own §4) is
-- satisfied structurally: every write below is inside this function,
-- and this function's first statement is an is_admin() check.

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

  -- FOR UPDATE: locks this request for the rest of the transaction, so
  -- two admins approving the same request at nearly the same instant
  -- cannot both succeed — unchanged from 020, and now load-bearing for
  -- a second reason: without it, a double approval could create two
  -- official rows from one submission.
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

  -- Re-run the submit-time duplicate check against the CURRENT table:
  -- an admin may have added this exact student by hand in the meantime,
  -- and creating a second row for them is the one outcome this phase
  -- explicitly rules out ("prevent duplicate official student records
  -- during approval", §6).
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

    -- Defence in depth. submit_student_profile_request() is the only
    -- thing that ever writes this column and already refuses a path
    -- outside the requester's own folder (Section 4a), and this table
    -- has no UPDATE policy for anyone to change it afterward — so this
    -- should be unreachable. It is checked anyway because this is the
    -- exact moment the value stops being a pending submission and
    -- becomes an official, publicly-served directory photo, and the
    -- cost of being wrong there is higher than the cost of one
    -- predicate call. An admin is told to reject rather than silently
    -- getting a record with no photo.
    IF v_request.submitted_avatar_path IS NOT NULL
       AND NOT is_own_student_avatar_path(v_request.submitted_avatar_path, v_request.requester_profile_id) THEN
      RAISE EXCEPTION 'The photo on this request does not belong to the requester — reject it and ask them to resubmit.' USING ERRCODE = '42501';
    END IF;

    BEGIN
      INSERT INTO students (
        batch_id, full_name, student_roll, department, avatar_path,
        claimed_profile_id, claimed_at
      )
      VALUES (
        v_batch_id,
        v_request.submitted_full_name,
        v_request.submitted_student_roll,
        v_request.submitted_department,
        v_request.submitted_avatar_path,
        v_request.requester_profile_id,
        now()
      )
      RETURNING id INTO v_student_id;
    EXCEPTION
      WHEN unique_violation THEN
        -- Either UNIQUE(batch_id, student_roll) (013) — another row with
        -- this roll appeared between the SELECT above and this INSERT —
        -- or idx_students_claimed_profile_id_unique (013), if the
        -- requester claimed something else in the same window. Both are
        -- genuine races the checks above cannot close on their own.
        RAISE EXCEPTION 'That roll number is already used in this batch, or this requester already claims another profile. Refresh and review this request again.' USING ERRCODE = '23505';
    END;
  ELSE
    -- ── Claim an existing official row — and ONLY claim it ──
    -- Two columns change, both of them about ownership. Every column
    -- describing the student stays exactly as the admin left it; see
    -- this function's header for why.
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
        -- idx_students_claimed_profile_id_unique (013) only: this
        -- statement no longer touches student_roll or batch_id, so
        -- UNIQUE(batch_id, student_roll) can no longer be reached from
        -- here at all.
        RAISE EXCEPTION 'This requester already claims another profile. Refresh and review this request again.' USING ERRCODE = '23505';
    END;

    IF v_updated IS NULL THEN
      -- The EXISTS check above already ruled out "already claimed", so 0
      -- rows updated can only mean this row's claimed_profile_id stopped
      -- being NULL between that check and this UPDATE — a genuine race
      -- with another writer. Same "impossible today, still guarded"
      -- caution 020's own version applies.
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
  'Pre-launch fix #3/#3b. Admin/Super Admin only (internal is_admin() '
  'check). Creates the official students row from the submitted data '
  'when none exists; when the submission matches an existing row, '
  'claims that row WITHOUT overwriting any of its columns. Sets '
  'claimed_profile_id/claimed_at and marks the request approved — all '
  'in one transaction. Called from '
  'services/students.service.js#approveClaimRequest().';

-- reject_claim_request(UUID, TEXT) is NOT redefined by this migration.
-- 020's version already does exactly what this workflow needs — mark
-- the request rejected with a reviewer, timestamp and optional reason,
-- and touch nothing else — and "nothing else" is now a larger promise
-- than it was: no students row is created, none is claimed, no member
-- access is granted, and the requester stays unclaimed and free to
-- submit a fresh request (the partial unique index only ever blocked
-- PENDING ones).


-- ─── 6. claim_requests_with_context — rebuilt ────────────────────
-- DROP + CREATE rather than CREATE OR REPLACE: the column list changes,
-- and CREATE OR REPLACE VIEW cannot add columns in the middle or change
-- ordering. WITH (security_invoker = on) is re-stated and is exactly as
-- load-bearing as 020's own comment says — without it this view would
-- run with its owner's rights and a student querying it would see every
-- request rather than only their own, silently defeating
-- claim_requests_select.
--
-- Every column 020's version exposed is still here with the same name
-- and meaning, so nothing reading this view breaks. The additions are
-- the submitted_* application itself, plus display_* columns that
-- COALESCE submitted -> official so one UI can render a self-submitted
-- request and a legacy 020 request identically.

DROP VIEW IF EXISTS claim_requests_with_context;

CREATE VIEW claim_requests_with_context
WITH (security_invoker = on)
AS
SELECT
  cr.id,
  cr.requester_profile_id,
  requester.display_name                                   AS requester_display_name,

  -- Resolved official row (NULL until one exists — see Section 1)
  cr.student_id,
  s.full_name                                              AS student_full_name,
  s.student_roll                                           AS student_roll,
  s.department                                             AS student_department,
  sb.label                                                 AS student_batch_label,
  s.claimed_profile_id                                     AS student_currently_claimed_by,

  -- The submitted application
  cr.submitted_full_name,
  cr.submitted_student_roll,
  cr.submitted_batch_id,
  b.label                                                  AS submitted_batch_label,
  b.intake_year                                            AS submitted_batch_intake_year,
  cr.submitted_department,
  cr.submitted_email,
  cr.submitted_avatar_path,

  -- What the UI should show, whichever kind of request this is
  COALESCE(cr.submitted_full_name, s.full_name)            AS display_full_name,
  COALESCE(cr.submitted_student_roll, s.student_roll)      AS display_student_roll,
  COALESCE(b.label, sb.label)                              AS display_batch_label,
  COALESCE(cr.submitted_department, s.department)          AS display_department,

  -- TRUE when this submission lines up with a directory record that
  -- already existed — the admin should verify identity before
  -- approving, since approving will link the account to THAT row
  -- rather than create a new one (Section 5).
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
  'Pre-launch fix #3/#3b. Read-only, security_invoker = on (load-'
  'bearing — see this migration''s Section 6). Used by '
  'services/students.service.js#getClaimRequests() (admin review '
  'queue) and #getMyProfileRequest() (the requester''s own status). '
  'RLS on the underlying table (claim_requests_select, 020) is what '
  'scopes each caller to the rows they may see.';


-- ─── Verify (informational — safe to run) ─────────────────────────
--
-- SELECT column_name, is_nullable FROM information_schema.columns
-- WHERE table_name = 'student_profile_claim_requests' ORDER BY ordinal_position;
-- -- Expect student_id nullable, and the six submitted_* columns present.
--
-- SELECT policyname, cmd FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'student_profile_claim_requests';
-- -- Expect exactly one row: claim_requests_select (SELECT). Unchanged by this migration.
--
-- SELECT proname, prosecdef FROM pg_proc
-- WHERE proname IN ('submit_student_profile_request', 'approve_claim_request',
--                   'reject_claim_request', 'submit_claim_request');
-- -- Expect prosecdef = true for all four.
--
-- SELECT proname, pg_get_function_identity_arguments(oid)
-- FROM pg_proc WHERE proname = 'submit_student_profile_request';
-- -- Expect EXACTLY ONE row, with five arguments and no p_email among
-- -- them. Two rows means the pre-DROP six-argument version survived and
-- -- a client can still reach the form that trusted a supplied email.
--
-- -- As a signed-in, unclaimed user (see scripts/test/01_functional_tests.sql
-- -- for this project's request.jwt.claims stubbing pattern):
-- -- SELECT submit_student_profile_request('Test Student', '1904029', '<batch id>', 'Chemical Engineering', NULL);
-- -- Expect: a new row, status = 'pending', submitted_* populated,
-- -- student_id NULL (or the matching row's id if that roll exists).
-- -- SELECT submitted_email FROM student_profile_claim_requests ORDER BY created_at DESC LIMIT 1;
-- -- Expect: the signed-in user's REAL account email, which was never
-- -- passed in — there is no argument for it.
-- -- SELECT count(*) FROM students WHERE full_name = 'Test Student';
-- -- Expect: 0 — nothing official is created before approval.
-- -- SELECT submit_student_profile_request('Test Student', '1904030', '<batch id>');
-- -- Expect: ERROR — You already have a profile request awaiting review.
-- --
-- -- Avatar path ownership, as that same user:
-- -- SELECT submit_student_profile_request('T', '1', '<batch id>', NULL, '<some other uid>/x.png');
-- -- Expect: ERROR — That photo could not be verified as yours.
-- -- SELECT submit_student_profile_request('T', '1', '<batch id>', NULL, 'admin/<student id>/x.png');
-- -- Expect: ERROR — same.
-- --
-- -- As an admin:
-- -- SELECT approve_claim_request('<that request id>');
-- -- Expect: status = 'approved', student_id now set; that students row
-- -- exists with claimed_profile_id = the requester.
-- --
-- -- Existing rows are not overwritten. Note an official student's
-- -- full_name/department/avatar_path, have a new account submit that
-- -- same batch + roll under a DIFFERENT name, then approve it:
-- -- SELECT full_name, student_roll, department, avatar_path, claimed_profile_id
-- -- FROM students WHERE id = '<that student id>';
-- -- Expect: every descriptive column UNCHANGED, only claimed_profile_id
-- -- and claimed_at newly set.
-- --
-- -- As a different, non-admin signed-in user:
-- -- SELECT approve_claim_request('<any request id>');  -- ERROR: Not authorized.
-- -- SELECT reject_claim_request('<any request id>');   -- ERROR: Not authorized.
-- -- UPDATE student_profile_claim_requests SET status = 'approved';  -- 0 rows (no UPDATE policy)
-- -- INSERT INTO students (batch_id, full_name) VALUES ('<batch id>', 'Me');  -- ERROR: RLS
-- -- UPDATE students SET claimed_profile_id = auth.uid();  -- 0 rows (no matching UPDATE policy)


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- -- Restores 020's shape. Will FAIL if any row has student_id IS NULL
-- -- (i.e. a self-submitted request that was never approved) — delete or
-- -- resolve those first; that failure is deliberate, since silently
-- -- dropping pending applications would lose real student submissions.
-- DROP VIEW IF EXISTS claim_requests_with_context;
-- ALTER TABLE student_profile_claim_requests
--   DROP CONSTRAINT IF EXISTS claim_requests_target_or_submission,
--   DROP CONSTRAINT IF EXISTS claim_requests_submitted_roll_not_blank,
--   DROP CONSTRAINT IF EXISTS claim_requests_submitted_name_not_blank;
-- ALTER TABLE student_profile_claim_requests
--   DROP COLUMN IF EXISTS submitted_full_name,
--   DROP COLUMN IF EXISTS submitted_student_roll,
--   DROP COLUMN IF EXISTS submitted_batch_id,
--   DROP COLUMN IF EXISTS submitted_department,
--   DROP COLUMN IF EXISTS submitted_email,
--   DROP COLUMN IF EXISTS submitted_avatar_path;
-- ALTER TABLE student_profile_claim_requests ALTER COLUMN student_id SET NOT NULL;
-- DROP INDEX IF EXISTS idx_claim_requests_requester_created;
-- DROP FUNCTION IF EXISTS submit_student_profile_request(TEXT, TEXT, UUID, TEXT, TEXT);
-- DROP FUNCTION IF EXISTS is_own_student_avatar_path(TEXT, UUID);
-- -- Then re-run 020's own Sections 3 and 4 to restore submit_claim_request()
-- -- and approve_claim_request() to their pre-021 bodies, and 020's
-- -- Section 5 to restore the view.
--
-- =============================================================
-- End of migration 021_student_profile_requests.sql
-- =============================================================

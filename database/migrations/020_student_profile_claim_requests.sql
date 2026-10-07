-- =============================================================
-- Migration: 020_student_profile_claim_requests.sql
-- ChE Vault — Pre-launch fix #3: Admin-Approved Profile Claim Requests
-- =============================================================
-- Replaces self-service profile claiming (a signed-in user directly
-- setting students.claimed_profile_id to themselves, via
-- claim_student_profile(), 014_student_profile_claiming.sql) with a
-- request/review workflow: a student SUBMITS a request naming which
-- existing students row is theirs; the row stays unclaimed until an
-- Admin/Super Admin APPROVES it. A student can never set their own
-- claimed_profile_id, mark a request approved, or review anyone's
-- request (including their own) — every write to this table's status
-- happens inside a SECURITY DEFINER RPC that checks is_admin() itself,
-- the same shape 010_vault_stats_rpc.sql/014 already use for "an
-- action needs to bypass RLS, guarded by an internal check instead."
--
--   Student
--     -> submit_claim_request(student_id)   [Section 3]
--     -> row created, status = 'pending'
--     -> Admin reviews (claim_requests_with_context, Section 5)
--     -> approve_claim_request(request_id)  [Section 4] — sets
--        students.claimed_profile_id, status -> 'approved'
--        OR
--     -> reject_claim_request(request_id, reason)  [Section 4] —
--        status -> 'rejected', claimed_profile_id untouched
--
-- Existing approved claims (rows where claimed_profile_id is already
-- set, from before this migration) are completely unaffected — this
-- migration adds a new table + three new/changed functions and
-- touches no existing column, constraint, or row.
--
-- Section-by-section:
--   1. claim_student_profile() (014) retired — now unconditionally
--      raises. Kept defined (not dropped) rather than removed
--      outright, so nothing that references the function name by
--      identity (a saved query, a test fixture) breaks outright; it
--      simply can no longer succeed for anyone, admin included — see
--      that section's own comment for why an "admin can still
--      self-claim" carve-out would not actually be useful.
--   2. student_profile_claim_requests — the new request/review table.
--   3. submit_claim_request() — student-facing RPC.
--   4. approve_claim_request() / reject_claim_request() — admin-only RPCs.
--   5. claim_requests_with_context — joined view for both the
--      student's own status view and the Admin review UI.
--
-- Prerequisites: 007_profiles_and_role_sync.sql (profiles, is_admin()),
-- 013_batch_and_student_directory.sql (students, batches,
-- idx_students_claimed_profile_id_unique), 014_student_profile_claiming.sql
-- (claimed_at, claim_student_profile() — retired, not dropped, by
-- this migration), 019_academic_resources_members_only.sql
-- (is_claimed_student()). Independent of 003-006/008-012/015-018.
--
-- Run order: execute this file once against your Supabase project via
-- the SQL editor (Dashboard -> SQL Editor -> New query), after 019
-- above. Safe to re-run: every statement is idempotent (CREATE OR
-- REPLACE FUNCTION, CREATE TABLE/INDEX/POLICY IF NOT EXISTS, DROP
-- POLICY IF EXISTS + CREATE, a duplicate_object-guarded trigger).
-- =============================================================


-- ─── 1. claim_student_profile() — retired ────────────────────────
-- Was: "any signed-in caller may claim one unclaimed students row as
-- themselves" (014). Is now: nobody may call this successfully, admin
-- included. An is_admin()-only version was considered instead (the
-- same guard Section 4's two new RPCs use) and rejected: v_uid inside
-- the old body was always auth.uid() — the CALLER's own id — so an
-- admin invoking it would only ever be able to claim a row as THEIR
-- OWN profile, never on a requester's behalf. That is not a useful
-- admin capability and is not what any part of this feature asks for
-- — approve_claim_request() (Section 4) is the one correct way a
-- claim gets finalized now, and it already knows the right profile
-- id to write (the request's requester_profile_id, not auth.uid()).
-- Kept defined with this same name/signature rather than dropped, so
-- nothing that references it by identity breaks outright.

CREATE OR REPLACE FUNCTION claim_student_profile(p_student_id UUID)
RETURNS students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RAISE EXCEPTION 'Self-service claiming has been retired. Submit a claim request instead (submit_claim_request()) for admin review.' USING ERRCODE = '42501';
END;
$$;

COMMENT ON FUNCTION claim_student_profile(UUID) IS
  'RETIRED as of 020_student_profile_claim_requests.sql — always '
  'raises now. Superseded by submit_claim_request() + '
  'approve_claim_request()/reject_claim_request() below. Kept defined '
  '(not dropped) only so the name/signature stays valid for anything '
  'that still references it by identity; nothing in this codebase '
  'calls it anymore (services/students.service.js no longer exports '
  'claimStudentProfile()).';


-- ─── 2. student_profile_claim_requests ────────────────────────────
-- One row per claim attempt — not one row per requester: a rejected
-- request does not block a fresh one (only a PENDING one does, via
-- the partial unique index below), so resubmission after a rejection
-- is just a new row, needing no student-facing UPDATE policy at all
-- (see Section on RLS below for why that matters).
--
-- requester_profile_id / reviewed_by both REFERENCE profiles(id), not
-- auth.users(id) directly — same choice students.claimed_profile_id
-- (013) already made, for the same reason: every other user-facing
-- FK in this schema points at profiles, and profiles.id IS
-- auth.users.id (007), so there is no loss of precision, only
-- consistency with the column this table exists to eventually set.
--
-- ON DELETE CASCADE for requester_profile_id (unlike
-- claimed_profile_id's own ON DELETE SET NULL, 013): a claim
-- *request* about a now-deleted account is not the kind of durable
-- directory data claimed_profile_id's SET NULL exists to preserve
-- (013's own comment: "the directory entry outlives a deleted
-- account") — there is no directory entry here to outlive, only a
-- request record that stops meaning anything once its requester is
-- gone. reviewed_by keeps SET NULL, matching claimed_profile_id's own
-- precedent exactly: the reviewED row (the request itself, and its
-- approved/rejected status) should survive a reviewING admin's
-- account later being deleted.

CREATE TABLE IF NOT EXISTS student_profile_claim_requests (
  id                    UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  requester_profile_id  UUID        NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  student_id            UUID        NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  status                TEXT        NOT NULL DEFAULT 'pending'
                                     CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by           UUID        REFERENCES profiles(id) ON DELETE SET NULL,
  reviewed_at           TIMESTAMPTZ,
  rejection_reason      TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Both reviewed_by and reviewed_at are set together, only once a
  -- request leaves 'pending' — enforced here rather than left to the
  -- two RPCs' own discipline alone, the same "the CHECK is the real
  -- guarantee, the RPC's own care is just where a friendly message
  -- comes from" reasoning 014's students_claimed_at_requires_claim
  -- gives for its own, analogous pair.
  CONSTRAINT claim_requests_reviewed_fields_together
    CHECK (
      (status = 'pending' AND reviewed_by IS NULL AND reviewed_at IS NULL)
      OR (status IN ('approved', 'rejected') AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL)
    ),

  -- A reason only ever means something once a request has actually
  -- been rejected — mirrors the same "only meaningful in one status"
  -- shape as the CHECK above, one column narrower.
  CONSTRAINT claim_requests_rejection_reason_only_when_rejected
    CHECK (status = 'rejected' OR rejection_reason IS NULL)
);

COMMENT ON TABLE student_profile_claim_requests IS
  'Pre-launch fix #3. A request to link an auth account to an '
  'existing students row, reviewed by an Admin/Super Admin before '
  'students.claimed_profile_id is ever set. Every status write goes '
  'through submit_claim_request()/approve_claim_request()/'
  'reject_claim_request() (this migration) — there is no INSERT/'
  'UPDATE/DELETE RLS policy on this table at all, by design (see the '
  'RLS section below).';

COMMENT ON COLUMN student_profile_claim_requests.student_id IS
  'The students row (013_batch_and_student_directory.sql) being '
  'requested — a reference, not a duplicated copy of that row''s '
  'name/roll/batch: the admin review UI joins back to the real row '
  '(see claim_requests_with_context, Section 5) so those fields can '
  'never drift out of sync with it.';

-- Guarantees "no duplicate requests" (this phase's own requirement) —
-- at most one PENDING request per requester, at the database layer,
-- not just in submit_claim_request()'s own pre-check (which exists
-- only to turn the constraint violation into a friendly message
-- before this index would ever need to fire — same division of
-- labor as idx_students_claimed_profile_id_unique (013) /
-- claim_student_profile()'s (014) own pre-check, before its own
-- retirement above). A rejected or approved request never counts
-- toward this: resubmitting after a rejection, or ever needing to
-- submit again after an admin later removes an approved claim
-- (adminRemoveClaim(), unchanged by this migration), both stay
-- possible with no special-case handling anywhere.
CREATE UNIQUE INDEX IF NOT EXISTS idx_claim_requests_one_pending_per_requester
  ON student_profile_claim_requests (requester_profile_id)
  WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_claim_requests_student_id ON student_profile_claim_requests(student_id);
CREATE INDEX IF NOT EXISTS idx_claim_requests_status     ON student_profile_claim_requests(status);

-- Reuses set_updated_at() from 003_academic_structure.sql — the same
-- "one trigger function, many tables" precedent 007/013 already
-- follow for their own updated_at columns.
DO $$ BEGIN
  CREATE TRIGGER trg_claim_requests_updated_at
    BEFORE UPDATE ON student_profile_claim_requests
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ── RLS ──
-- SELECT only, and only one policy: a requester may read their own
-- request(s) (so the student-facing status view — "pending" /
-- "rejected: <reason>" — needs no RPC of its own, just a plain
-- filtered SELECT through the view in Section 5), or an admin may
-- read every request (for the review queue). No INSERT, UPDATE, or
-- DELETE policy exists on this table AT ALL:
--   * INSERT happens only inside submit_claim_request() (Section 3),
--     which is SECURITY DEFINER and so needs no INSERT policy to
--     succeed — the same reason claim_student_profile() (014) never
--     needed an UPDATE policy on `students` for a non-admin caller.
--   * UPDATE (the only way status/reviewed_by/reviewed_at/
--     rejection_reason can ever change) happens only inside
--     approve_claim_request()/reject_claim_request() (Section 4),
--     same reasoning.
--   * No DELETE path exists anywhere in this feature; omitting a
--     DELETE policy is this migration's own choice, not a gap it
--     failed to close — the SQL editor remains available for the
--     rare manual cleanup this project's own migration-running
--     instructions already treat as an escape hatch elsewhere.
-- Deliberately NOT giving admins a blanket UPDATE policy here (unlike
-- almost every other table in this schema, which does grant one) —
-- see this migration's own header: the two RPCs are the ONLY
-- correct way to change a request's status precisely because they
-- also touch `students` in the same transaction; a raw admin
-- .update() on just this table could set status = 'approved' without
-- ever touching students.claimed_profile_id, leaving the two tables
-- inconsistent with each other in a way nothing else in this project
-- would catch.

ALTER TABLE student_profile_claim_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "claim_requests_select" ON student_profile_claim_requests;
CREATE POLICY "claim_requests_select"
  ON student_profile_claim_requests FOR SELECT
  USING (
    requester_profile_id = auth.uid()
    OR is_admin()
  );


-- ─── 3. submit_claim_request() — student-facing RPC ──────────────
-- Lets the signed-in caller request ONE unclaimed student row as
-- themselves. Same overall shape as claim_student_profile() (014)
-- before its retirement above — signed-in check, existence check,
-- friendly pre-checks before the write, a race-safe EXCEPTION handler
-- around the write itself — just inserting a pending request instead
-- of writing claimed_profile_id directly.

CREATE OR REPLACE FUNCTION submit_claim_request(p_student_id UUID)
RETURNS student_profile_claim_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_row student_profile_claim_requests;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'You need to sign in before requesting a profile.' USING ERRCODE = '42501';
  END IF;

  IF p_student_id IS NULL THEN
    RAISE EXCEPTION 'A student is required.' USING ERRCODE = '22004';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM students WHERE id = p_student_id) THEN
    RAISE EXCEPTION 'That student profile no longer exists.' USING ERRCODE = 'P0002';
  END IF;

  IF is_claimed_student() THEN
    RAISE EXCEPTION 'You already have a claimed profile.' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (SELECT 1 FROM students WHERE id = p_student_id AND claimed_profile_id IS NOT NULL) THEN
    RAISE EXCEPTION 'This profile has already been claimed.' USING ERRCODE = '23505';
  END IF;

  IF EXISTS (
    SELECT 1 FROM student_profile_claim_requests
    WHERE requester_profile_id = v_uid AND status = 'pending'
  ) THEN
    RAISE EXCEPTION 'You already have a pending request. Please wait for it to be reviewed.' USING ERRCODE = '23505';
  END IF;

  -- Nested block: the EXCEPTION handler below must catch ONLY a
  -- genuine race on idx_claim_requests_one_pending_per_requester
  -- (two submit calls from the same caller landing at almost the same
  -- instant, both passing the pre-check above before either commits)
  -- — same "manual pre-check message vs. a real constraint-violation
  -- catch, kept as two separate things" reasoning
  -- claim_student_profile() (014) documents for its own, structurally
  -- identical situation.
  BEGIN
    INSERT INTO student_profile_claim_requests (requester_profile_id, student_id, status)
    VALUES (v_uid, p_student_id, 'pending')
    RETURNING * INTO v_row;
  EXCEPTION
    WHEN unique_violation THEN
      RAISE EXCEPTION 'You already have a pending request. Please wait for it to be reviewed.' USING ERRCODE = '23505';
    WHEN foreign_key_violation THEN
      -- requester_profile_id REFERENCES profiles(id): would only
      -- happen if the caller has no profiles row, which
      -- handle_new_user() (007) is supposed to prevent — same
      -- defensive fallback claim_student_profile() (014) kept for
      -- its structurally identical FK.
      RAISE EXCEPTION 'Your account profile could not be found. Please contact an admin.' USING ERRCODE = '23503';
  END;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION submit_claim_request(UUID) IS
  'Pre-launch fix #3. SECURITY DEFINER — lets any signed-in caller '
  'submit a PENDING request to claim one unclaimed students row as '
  'themselves; does not set claimed_profile_id. Called from '
  'services/students.service.js#submitClaimRequest().';


-- ─── 4. approve_claim_request() / reject_claim_request() ─────────
-- Admin-only. Both guarded by an internal is_admin() check (not an
-- RLS policy — this table has none for UPDATE, see Section 2's own
-- comment) — same shape get_vault_stats() (010) already uses for
-- "an admin-only RPC checks its own caller instead of relying on a
-- policy". approve_claim_request() is the only place
-- students.claimed_profile_id is ever set as a *result* of this
-- feature; it does so and marks the request approved in the same
-- transaction, so the two tables can never observably disagree with
-- each other (the exact inconsistency Section 2's RLS comment
-- explains a blanket admin UPDATE policy on just this table could
-- have allowed).

CREATE OR REPLACE FUNCTION approve_claim_request(p_request_id UUID)
RETURNS student_profile_claim_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_request student_profile_claim_requests;
  v_row students;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'A request is required.' USING ERRCODE = '22004';
  END IF;

  -- FOR UPDATE: locks this request row for the rest of this
  -- transaction, so two admins approving/rejecting the SAME request
  -- at nearly the same instant can't both succeed — the "prevent
  -- double approval/race conditions" requirement this phase's own
  -- brief calls out by name. Sibling concern to
  -- idx_students_claimed_profile_id_unique (013) below, which guards
  -- the OTHER side of the same race (two DIFFERENT, both-pending
  -- requests for the same student somehow both being approved).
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

  IF EXISTS (SELECT 1 FROM students WHERE id = v_request.student_id AND claimed_profile_id IS NOT NULL) THEN
    RAISE EXCEPTION 'This student profile has already been claimed — reject this request instead.' USING ERRCODE = '23505';
  END IF;

  BEGIN
    UPDATE students
    SET claimed_profile_id = v_request.requester_profile_id,
        claimed_at = now()
    WHERE id = v_request.student_id
      AND claimed_profile_id IS NULL
    RETURNING * INTO v_row;
  EXCEPTION
    WHEN unique_violation THEN
      -- idx_students_claimed_profile_id_unique (013): this requester
      -- already claims a DIFFERENT row — e.g. an earlier request of
      -- theirs for a different student was approved first.
      RAISE EXCEPTION 'This requester already claims a different student profile.' USING ERRCODE = '23505';
  END;

  IF v_row.id IS NULL THEN
    -- The EXISTS check above already ruled out "already claimed", and
    -- the block above already ruled out "requester claims a different
    -- row" — so 0 rows updated here can only mean this exact row's
    -- claimed_profile_id stopped being NULL between those checks and
    -- this UPDATE (a genuine race with some OTHER concurrent writer).
    RAISE EXCEPTION 'This student profile has already been claimed — reject this request instead.' USING ERRCODE = '23505';
  END IF;

  UPDATE student_profile_claim_requests
  SET status = 'approved',
      reviewed_by = auth.uid(),
      reviewed_at = now()
  WHERE id = p_request_id
  RETURNING * INTO v_request;

  RETURN v_request;
END;
$$;

CREATE OR REPLACE FUNCTION reject_claim_request(p_request_id UUID, p_reason TEXT DEFAULT NULL)
RETURNS student_profile_claim_requests
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row student_profile_claim_requests;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  IF p_request_id IS NULL THEN
    RAISE EXCEPTION 'A request is required.' USING ERRCODE = '22004';
  END IF;

  -- One atomic UPDATE, its own WHERE clause re-checking status =
  -- 'pending' — no separate FOR UPDATE lock needed the way
  -- approve_claim_request() above needs one: that function's checks
  -- and its eventual write span two tables and several statements,
  -- this one is a single statement against a single table, so
  -- Postgres's own per-statement atomicity is already enough to
  -- prevent two concurrent rejects (or a reject racing an approve)
  -- from both succeeding.
  UPDATE student_profile_claim_requests
  SET status = 'rejected',
      reviewed_by = auth.uid(),
      reviewed_at = now(),
      rejection_reason = p_reason
  WHERE id = p_request_id
    AND status = 'pending'
  RETURNING * INTO v_row;

  IF v_row.id IS NULL THEN
    IF EXISTS (SELECT 1 FROM student_profile_claim_requests WHERE id = p_request_id) THEN
      RAISE EXCEPTION 'This request has already been reviewed.' USING ERRCODE = '23505';
    ELSE
      RAISE EXCEPTION 'That request no longer exists.' USING ERRCODE = 'P0002';
    END IF;
  END IF;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION approve_claim_request(UUID) IS
  'Pre-launch fix #3. Admin/Super Admin only (internal is_admin() '
  'check). Sets students.claimed_profile_id/claimed_at and marks the '
  'request approved, atomically. Called from '
  'services/students.service.js#approveClaimRequest().';

COMMENT ON FUNCTION reject_claim_request(UUID, TEXT) IS
  'Pre-launch fix #3. Admin/Super Admin only (internal is_admin() '
  'check). Marks the request rejected; never touches '
  'students.claimed_profile_id. Called from '
  'services/students.service.js#rejectClaimRequest().';


-- ─── 5. claim_requests_with_context ───────────────────────────────
-- Joined, read-only view for both call sites this table has: the
-- Admin review queue (needs the requester's name and the target
-- student's name/roll/department/batch to review anything at all) and
-- the student's own "your request is pending"/"was declined" status
-- view (needs the target student's name, to say what they requested).
-- One view, not two, since RLS on the underlying table already scopes
-- each caller to what they're allowed to see — see the
-- security_invoker note below, and Section 2's RLS section above for
-- the policy itself.
--
-- WITH (security_invoker = on) — same requirement
-- resources_with_context (005/019) already documents, worth repeating
-- because getting this wrong here is exactly as silent a bypass:
-- without it, this view would run as its owner (typically a superuser
-- role in Supabase) for RLS purposes, and a STUDENT querying it would
-- see every row rather than only their own — completely undermining
-- Section 2's RLS policy for anyone who reads through this view
-- instead of the base table directly. With it on, the view enforces
-- the exact same claim_requests_select policy as querying the base
-- table would.
--
-- requester.display_name / reviewer.display_name only (no email):
-- profiles has no email column (it lives on auth.users only, not
-- exposed to a PostgREST client) — same limitation
-- pages/admin/AdminUsersPage.js's own search already documents for
-- itself ("display_name only, the one text field this sprint's search
-- covers"), not something this view can work around.

CREATE OR REPLACE VIEW claim_requests_with_context
WITH (security_invoker = on)
AS
SELECT
  cr.id,
  cr.requester_profile_id,
  requester.display_name          AS requester_display_name,
  cr.student_id,
  s.full_name                     AS student_full_name,
  s.student_roll                  AS student_roll,
  s.department                    AS student_department,
  b.label                         AS student_batch_label,
  s.claimed_profile_id            AS student_currently_claimed_by,
  cr.status,
  cr.reviewed_by,
  reviewer.display_name           AS reviewer_display_name,
  cr.reviewed_at,
  cr.rejection_reason,
  cr.created_at,
  cr.updated_at
FROM student_profile_claim_requests cr
JOIN profiles requester ON requester.id = cr.requester_profile_id
JOIN students s          ON s.id = cr.student_id
LEFT JOIN batches b       ON b.id = s.batch_id
LEFT JOIN profiles reviewer ON reviewer.id = cr.reviewed_by;

COMMENT ON VIEW claim_requests_with_context IS
  'Pre-launch fix #3. Read-only, security_invoker = on (see this '
  'migration''s own Section 5 comment for why that flag is load- '
  'bearing here, not decorative). Used by both '
  'services/students.service.js#getClaimRequests() (Admin review '
  'queue) and #getMyClaimRequest() (the requester''s own status) — '
  'RLS on the underlying table (claim_requests_select) is what '
  'actually scopes each caller to the rows they may see.';


-- ─── Verify (informational — safe to run) ─────────────────────────
--
-- SELECT proname, prosecdef FROM pg_proc
-- WHERE proname IN ('claim_student_profile', 'submit_claim_request',
--                    'approve_claim_request', 'reject_claim_request');
-- -- Expect prosecdef = true (SECURITY DEFINER) for all four.
--
-- SELECT policyname, cmd, qual FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'student_profile_claim_requests';
-- -- Expect exactly one row: claim_requests_select (SELECT).
--
-- SELECT indexname FROM pg_indexes
-- WHERE tablename = 'student_profile_claim_requests';
-- -- Expect the primary key index plus idx_claim_requests_one_pending_per_requester,
-- -- idx_claim_requests_student_id, idx_claim_requests_status.
--
-- -- As a signed-in, unclaimed user (see scripts/test/01_functional_tests.sql
-- -- for this project's local request.jwt.claims stubbing pattern):
-- -- SELECT claim_student_profile('<any student id>');
-- -- Expect: ERROR — Self-service claiming has been retired.
-- -- SELECT submit_claim_request('<an unclaimed student id>');
-- -- Expect: the new row, status = 'pending'.
-- -- SELECT submit_claim_request('<a different unclaimed student id>');
-- -- Expect: ERROR — You already have a pending request.
-- --
-- -- As that same request's target admin:
-- -- SELECT approve_claim_request('<the request id above>');
-- -- Expect: the request row, status = 'approved'; the students row
-- -- now has claimed_profile_id set to the requester.
--
-- -- As a DIFFERENT, non-admin signed-in user, trying to review
-- -- someone else's request:
-- -- SELECT approve_claim_request('<any request id>');
-- -- Expect: ERROR — Not authorized.
-- -- SELECT * FROM student_profile_claim_requests WHERE id = '<someone else''s request id>';
-- -- Expect: 0 rows (claim_requests_select only lets them see their own).


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP VIEW IF EXISTS claim_requests_with_context;
-- DROP FUNCTION IF EXISTS reject_claim_request(UUID, TEXT);
-- DROP FUNCTION IF EXISTS approve_claim_request(UUID);
-- DROP FUNCTION IF EXISTS submit_claim_request(UUID);
-- DROP POLICY IF EXISTS "claim_requests_select" ON student_profile_claim_requests;
-- DROP TABLE IF EXISTS student_profile_claim_requests;
--
-- -- Restoring claim_student_profile() to its pre-retirement (014)
-- -- behaviour is NOT included here — re-run 014's own
-- -- CREATE OR REPLACE FUNCTION claim_student_profile(...) block
-- -- directly if self-service claiming is ever genuinely intended to
-- -- come back, rather than assuming this rollback alone restores it.
--
-- =============================================================
-- End of migration 020_student_profile_claim_requests.sql
-- =============================================================

-- =============================================================
-- Migration: 014_student_profile_claiming.sql
-- ChE Vault — Sprint 2 Phase 4: Student Profile Claiming
-- =============================================================
-- Ships the claiming *workflow* that 013_batch_and_student_directory.sql
-- deliberately left for "a later phase": students.claimed_profile_id
-- (+ its FK to profiles and its partial unique index) already exist —
-- this migration does not touch that column. It adds:
--
--   1. students.claimed_at — a timestamp companion column so the UI
--      can show *when* a profile was claimed, not just that it is.
--   2. claim_student_profile(p_student_id) — a SECURITY DEFINER RPC
--      that lets a signed-in user claim exactly one unclaimed student
--      row as themselves.
--
-- No new RLS policy is added. students_update_admin (013) already
-- grants admins unrestricted UPDATE on this table with no column
-- restriction, so "admin removes a claim" is just
-- services/students.service.js#adminRemoveClaim() doing a plain
-- .update({ claimed_profile_id: null, claimed_at: null }) through
-- that existing policy — the same path every other admin edit to this
-- table already takes. The only genuinely NEW privilege this feature
-- needs is "a non-admin may set claimed_profile_id on a row that
-- isn't theirs to (in general) edit", which is narrow and
-- self/row-specific enough that it does not belong in a general
-- students UPDATE policy — it is handled entirely inside the RPC
-- below, the same reasoning 010_vault_stats_rpc.sql already documents
-- for using SECURITY DEFINER + an internal check instead of RLS.
--
-- Design choices:
--   * LANGUAGE plpgsql + SECURITY DEFINER, same shape as
--     get_vault_stats() (010) — bypasses RLS so the function can
--     write to a row the caller's own RLS wouldn't otherwise let them
--     UPDATE, guarded by an internal auth.uid() check instead (a
--     signed-in-user check here, rather than that function's
--     is_admin() check, since claiming is for any signed-in user, not
--     just admins). search_path pinned to public for the same
--     search-path-hijacking reason 007/010 already document.
--   * No explicit GRANT EXECUTE statement, matching get_vault_stats()
--     (010) — Postgres grants EXECUTE on new functions to PUBLIC by
--     default, and this project has not revoked that default anywhere
--     so far.
--   * idx_students_claimed_profile_id_unique (013) is what actually
--     guarantees "at most one claimed row per profile" even under a
--     race between two concurrent claim attempts by the same caller
--     on two different rows — this function's own pre-checks exist
--     only to turn the two ways a claim attempt can fail into clear,
--     specific messages instead of a raw constraint-violation string
--     reaching the UI; removing them would not make the feature
--     incorrect, only ruder.
--   * RETURNS students (the row itself), not json — the caller
--     (services/students.service.js#claimStudentProfile()) wants the
--     fresh row (including the new claimed_at) back without a second
--     round trip, and PostgREST already serialises a composite row
--     result to a JSON object for a client.rpc() caller, same as any
--     other RPC return type.
--
-- Prerequisites: 003_academic_structure.sql (is_admin(), unused here
-- but is_admin()'s search_path-pinning precedent is followed),
-- 007_profiles_and_role_sync.sql (profiles, handle_new_user()), and
-- 013_batch_and_student_directory.sql (students, claimed_profile_id,
-- idx_students_claimed_profile_id_unique) must already be applied.
-- Independent of 004/005/006/008/009/010/011/012.
--
-- Run order: execute this file once against your Supabase project via
-- the SQL editor (Dashboard → SQL Editor → New query), after 013
-- above. Safe to re-run: the ALTER TABLE below is guarded with a
-- column-existence check and the function is CREATE OR REPLACE.
-- =============================================================


-- ─── 1. students.claimed_at ──────────────────────────────────────
-- Companion to claimed_profile_id (013): records *when* a claim was
-- made, so the UI (Account page "claimed profile" section) can show
-- a claimed date without repurposing updated_at, which also changes
-- on unrelated admin edits (e.g. a later bio/roll correction) and
-- would silently drift away from the true claim date.
--
-- Nullable alongside claimed_profile_id: the CHECK below guarantees
-- claimed_at is always set whenever claimed_profile_id is (so no
-- consumer of this table ever sees a "claimed" row with an unknown
-- claim date) — one-directional, not the both-null-or-both-set pair
-- it might look like at first; see that CHECK's own comment for
-- exactly why the other direction can't be enforced here.

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'students' AND column_name = 'claimed_at'
  ) THEN
    ALTER TABLE students ADD COLUMN claimed_at TIMESTAMPTZ;
  END IF;
END;
$$;

ALTER TABLE students DROP CONSTRAINT IF EXISTS students_claimed_at_requires_claim;
ALTER TABLE students ADD CONSTRAINT students_claimed_at_requires_claim
  CHECK (claimed_profile_id IS NULL OR claimed_at IS NOT NULL);
-- One-directional by necessity, not a simplification: claimed_profile_id
-- REFERENCES profiles(id) ON DELETE SET NULL (013) — when a profiles row
-- is deleted, Postgres sets claimed_profile_id to NULL on this row as
-- part of that same statement, with no way for the FK action itself to
-- also touch claimed_at. A bidirectional version of this CHECK (i.e. also
-- requiring claimed_at IS NULL whenever claimed_profile_id IS NULL) would
-- make that FK action's own UPDATE violate this CHECK and fail — which
-- would mean deleting an account that has claimed a directory entry
-- starts erroring where it previously always worked, a regression this
-- phase must not introduce (confirmed by testing both versions of this
-- constraint against that exact scenario). This direction is the one
-- that actually matters anyway: it guarantees claim_student_profile()
-- (below) can never leave a row claimed without a claimed_at, which is
-- the state application code would otherwise have to defend against; a
-- claimed_at surviving on an otherwise-unclaimed row after the FK action
-- runs is inert leftover data, not a correctness problem, since every
-- consumer in this codebase (StudentCard.js, AccountPage.js,
-- StudentsPanel.js) treats claimed_profile_id, never claimed_at, as the
-- source of truth for "is this claimed" — and re-claiming that row later
-- overwrites claimed_at with a fresh value regardless.

COMMENT ON COLUMN students.claimed_at IS
  'When this entry was claimed (set by claim_student_profile(); cleared '
  'together with claimed_profile_id when an admin removes a claim). Never '
  'set while claimed_profile_id is NULL (students_claimed_at_requires_claim) '
  '— but MAY remain set after claimed_profile_id reverts to NULL via that '
  'column''s own ON DELETE SET NULL (013), which cannot clear claimed_at in '
  'the same action; harmless leftover data, not a state any code here reads.';

-- Refresh the 013 comment on claimed_profile_id itself — it correctly
-- said "no claiming workflow exists yet" as of that migration; this
-- one ships that workflow, so the live column comment should say so.
COMMENT ON COLUMN students.claimed_profile_id IS
  'Optional link to the profiles row (real account) that has claimed this '
  'directory entry as themselves. Nullable + ON DELETE SET NULL so the '
  'directory entry outlives a deleted account — same precedent as '
  'resources.uploaded_by in migration 005. Set via claim_student_profile() '
  '(014); cleared by an admin through the ordinary students UPDATE policy '
  '(students_update_admin, 013). idx_students_claimed_profile_id_unique '
  '(013) enforces at most one claimed entry per profile.';


-- ─── 2. claim_student_profile() ──────────────────────────────────
-- Lets the signed-in caller claim ONE unclaimed student row as
-- themselves. See the file header above for why this is a SECURITY
-- DEFINER function rather than a self-service RLS policy.

CREATE OR REPLACE FUNCTION claim_student_profile(p_student_id UUID)
RETURNS students
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID;
  v_row students;
BEGIN
  v_uid := auth.uid();

  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'You need to sign in before claiming a profile.' USING ERRCODE = '42501';
  END IF;

  IF p_student_id IS NULL THEN
    RAISE EXCEPTION 'A student is required.' USING ERRCODE = '22004';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM students WHERE id = p_student_id) THEN
    RAISE EXCEPTION 'That student profile no longer exists.' USING ERRCODE = 'P0002';
  END IF;

  -- Nested block: the EXCEPTION handlers below must catch ONLY a
  -- genuine constraint violation from THIS UPDATE, not the separate,
  -- manual "0 rows updated" RAISE a few lines further down — that
  -- RAISE also uses SQLSTATE 23505 (see its own comment for why), and
  -- an EXCEPTION WHEN unique_violation attached to the whole function
  -- body would catch that manual RAISE too and overwrite its message
  -- with this block's "different profile" one, which would be wrong:
  -- reaching that RAISE always means THIS specific row was already
  -- claimed, never that the caller claims a different one.
  BEGIN
    UPDATE students
    SET claimed_profile_id = v_uid,
        claimed_at = now()
    WHERE id = p_student_id
      AND claimed_profile_id IS NULL
    RETURNING * INTO v_row;
  EXCEPTION
    WHEN unique_violation THEN
      -- idx_students_claimed_profile_id_unique (013): this caller
      -- already claims a DIFFERENT row (the UPDATE's WHERE clause
      -- matched p_student_id fine — it was truly unclaimed — but
      -- writing v_uid into it would create a second occurrence of
      -- v_uid in the unique index). Re-raised with a stable, friendly
      -- message instead of the raw constraint text.
      RAISE EXCEPTION 'You have already claimed a different student profile. An admin can remove that claim first if you need to change it.' USING ERRCODE = '23505';
    WHEN foreign_key_violation THEN
      -- claimed_profile_id REFERENCES profiles(id) (013): would only
      -- happen if an authenticated caller has no profiles row, which
      -- handle_new_user() (007) is supposed to prevent. Kept as a
      -- defensive, friendly fallback rather than letting a raw FK
      -- error surface.
      RAISE EXCEPTION 'Your account profile could not be found. Please contact an admin.' USING ERRCODE = '23503';
  END;

  IF v_row.id IS NULL THEN
    -- The EXISTS check above already ruled out "row doesn't exist",
    -- and the block above already ruled out "caller already claims a
    -- different row" (it would have raised by now if so), so 0 rows
    -- updated here can only mean claimed_profile_id was no longer
    -- NULL by the time the UPDATE ran — i.e. this exact row was
    -- already claimed (by someone else, or by this same caller
    -- retrying their own earlier claim on it).
    RAISE EXCEPTION 'This profile has already been claimed.' USING ERRCODE = '23505';
  END IF;

  RETURN v_row;
END;
$$;

COMMENT ON FUNCTION claim_student_profile(UUID) IS
  'Student Profile Claiming (Sprint 2 Phase 4). SECURITY DEFINER — lets '
  'any signed-in caller claim one unclaimed students row as themselves, '
  'guarded by an internal auth.uid() check rather than a students RLS '
  'policy. Called from services/students.service.js#claimStudentProfile().';


-- ─── Verify (informational — safe to run) ────────────────────────
--
-- SELECT column_name, data_type, is_nullable
-- FROM   information_schema.columns
-- WHERE  table_name = 'students' AND column_name = 'claimed_at';
--
-- SELECT conname FROM pg_constraint WHERE conname = 'students_claimed_at_requires_claim';
--
-- SELECT proname, prosecdef FROM pg_proc WHERE proname = 'claim_student_profile';
-- -- Expect prosecdef = true (SECURITY DEFINER).
--
-- -- As a signed-in user (see scripts/test/01_functional_tests.sql for
-- -- how this project sets request.jwt.claims / ROLE for local testing):
-- -- SELECT claim_student_profile('<an unclaimed student id>');
-- -- Expect: the updated row, claimed_profile_id = auth.uid(), claimed_at set.
-- -- SELECT claim_student_profile('<the same student id again>');
-- -- Expect: ERROR — This profile has already been claimed.


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP FUNCTION IF EXISTS claim_student_profile(UUID);
-- ALTER TABLE students DROP CONSTRAINT IF EXISTS students_claimed_at_requires_claim;
-- ALTER TABLE students DROP COLUMN IF EXISTS claimed_at;
--
-- =============================================================
-- End of migration 014_student_profile_claiming.sql
-- =============================================================

-- =============================================================
-- Migration: 013_batch_and_student_directory.sql
-- ChE Vault — Sprint 2 Phase 1: Batch & Student Directory Database Foundation
-- =============================================================
-- Introduces the data layer for the Student Directory ("Meet Batch"):
--
--   batches    (one row per admission cohort, e.g. "2021 Batch")
--       └── students   (directory entries within a batch)
--
-- Every student belongs to exactly one batch (students.batch_id, a
-- NOT NULL FK). A student MAY optionally be "claimed" by a real
-- account via students.claimed_profile_id → profiles.id — that
-- column/FK/index are created here so a later phase has somewhere to
-- write to, but the claiming workflow itself (who can set it, any
-- self-service RLS, any RPC) is explicitly NOT part of this migration.
--
-- This migration ONLY creates database structure. No UI, no service
-- layer (students.service.js is a later phase), no admin pages, no
-- directory pages, no claiming logic, and no changes to
-- academic_years / semesters / subjects / categories / resources /
-- storage / profiles are made here.
--
-- Prerequisites: 003_academic_structure.sql (is_admin(), set_updated_at())
-- and 007_profiles_and_role_sync.sql (profiles table) must already be
-- applied. Independent of 004/005/006/008/009/010/011/012.
--
-- Run order: execute this file once against your Supabase project
-- via the SQL editor (Dashboard → SQL Editor → New query), after 003
-- and 007 above. Safe to re-run: every statement below is idempotent.
-- =============================================================


-- ─── 1. batches ─────────────────────────────────────────────────
-- One row per admission cohort ("2021 Batch", "2022 Batch", …).
-- Mirrors the is_active / display_order pattern academic_years /
-- semesters / subjects already use for manually-curated lists. No
-- seed data — unlike those tables, batches are admin-entered; there
-- is no fixed, known-in-advance list to seed.

CREATE TABLE IF NOT EXISTS batches (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  label         TEXT        NOT NULL,             -- e.g. '2021 Batch'
  intake_year   SMALLINT    NOT NULL,              -- calendar year, e.g. 2021
  is_active     BOOLEAN     NOT NULL DEFAULT TRUE,
  display_order SMALLINT    NOT NULL DEFAULT 0,   -- manual sort override
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- ── Validation ──────────────────────────────────────────────
  CONSTRAINT batches_label_not_blank
    CHECK (btrim(label) <> ''),

  CONSTRAINT batches_intake_year_range
    CHECK (intake_year BETWEEN 2000 AND 2100)
);

COMMENT ON TABLE  batches IS
  'One row per admission cohort for the Student Directory ("Meet Batch"), '
  'e.g. "2021 Batch". Admin-entered — no seed data, unlike the fixed '
  'academic_years/categories lookups.';
COMMENT ON COLUMN batches.label IS 'Human-readable label shown in the UI, e.g. "2021 Batch".';
COMMENT ON COLUMN batches.intake_year IS 'Calendar year the batch was admitted, e.g. 2021.';
COMMENT ON COLUMN batches.is_active IS 'Inactive batches are hidden from students but kept in the database.';
COMMENT ON COLUMN batches.display_order IS 'Overrides intake_year sort when non-zero.';


-- ─── 2. students ────────────────────────────────────────────────
-- One row per Student Directory entry. Each student belongs to
-- exactly one batch. claimed_profile_id is an optional pointer to a
-- real account (profiles.id) — the column/FK/index exist so a later
-- claiming feature has somewhere to write to; no claiming logic, RPC,
-- or self-service RLS is implemented in this migration.

CREATE TABLE IF NOT EXISTS students (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  batch_id            UUID        NOT NULL REFERENCES batches(id) ON DELETE RESTRICT,

  full_name           TEXT        NOT NULL,
  nickname            TEXT,                     -- optional
  facebook_url        TEXT,                     -- optional; no format CHECK (matches profiles.avatar_url)
  department          TEXT,                     -- optional; no fixed list
  student_roll        TEXT,                     -- optional; unknown until entered — see constraint below
  avatar_url          TEXT,                     -- optional
  bio                 TEXT,                     -- optional

  claimed_profile_id  UUID          REFERENCES profiles(id) ON DELETE SET NULL,

  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- ── Validation ──────────────────────────────────────────────
  CONSTRAINT students_full_name_not_blank
    CHECK (btrim(full_name) <> ''),

  -- student_roll is nullable — a directory entry can exist before its
  -- roll number is known — but when present it must not be an empty
  -- string. This keeps "unknown" represented exactly one way (NULL),
  -- which matters because the UNIQUE constraint below only exempts
  -- true NULLs: two '' rolls in the same batch would collide and
  -- block the second "roll not yet known" student, defeating the
  -- point of making this column nullable in the first place.
  CONSTRAINT students_student_roll_not_blank
    CHECK (student_roll IS NULL OR btrim(student_roll) <> ''),

  -- Prevents duplicate roll numbers within the same batch once a roll
  -- IS entered. Rows with student_roll IS NULL are exempt (Postgres
  -- UNIQUE treats NULLs as distinct), so any number of "roll not yet
  -- known" students can coexist in one batch.
  UNIQUE (batch_id, student_roll)
);

COMMENT ON TABLE  students IS
  'Student Directory ("Meet Batch") entries. Each row belongs to exactly '
  'one batch (batch_id). Optionally linked to a real account via '
  'claimed_profile_id — column/FK/index only; the claiming workflow is a '
  'later phase.';
COMMENT ON COLUMN students.batch_id IS
  'The batch this directory entry belongs to. ON DELETE RESTRICT — a '
  'batch cannot be deleted while it still has students; they must be '
  'removed or reassigned first. Same precedent as resources.category_id '
  'in migration 005, not a new pattern for this schema.';
COMMENT ON COLUMN students.student_roll IS
  'Roll number within the batch. Nullable — a directory entry can be '
  'created before its roll number is known. When present, must be '
  'non-blank and unique per batch (see the UNIQUE(batch_id, student_roll) '
  'table constraint above).';
COMMENT ON COLUMN students.claimed_profile_id IS
  'Optional link to the profiles row (real account) that has claimed this '
  'directory entry as themselves. Nullable + ON DELETE SET NULL so the '
  'directory entry outlives a deleted account — same precedent as '
  'resources.uploaded_by in migration 005. No claiming workflow exists '
  'yet; idx_students_claimed_profile_id_unique below already enforces at '
  'most one claimed entry per profile.';
COMMENT ON COLUMN students.facebook_url IS 'Optional Facebook profile URL. Free text — no format validation at the DB layer.';
COMMENT ON COLUMN students.department IS 'Optional department label. Free text — no fixed list exists yet.';


-- ─── 3. updated_at triggers ──────────────────────────────────────
-- Reuses the shared set_updated_at() function created in
-- 003_academic_structure.sql — not redefined here, same "one trigger
-- function, many tables" pattern 007_profiles_and_role_sync.sql
-- already follows.

DROP TRIGGER IF EXISTS trg_batches_updated_at ON batches;
CREATE TRIGGER trg_batches_updated_at
  BEFORE UPDATE ON batches
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_students_updated_at ON students;
CREATE TRIGGER trg_students_updated_at
  BEFORE UPDATE ON students
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ─── 4. Indexes ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_batches_is_active
  ON batches(is_active);

CREATE INDEX IF NOT EXISTS idx_batches_display_order
  ON batches(display_order);

CREATE INDEX IF NOT EXISTS idx_students_batch_id
  ON students(batch_id);

-- Supports name-based search/sort in a future directory page.
CREATE INDEX IF NOT EXISTS idx_students_full_name
  ON students(full_name);

-- Enforces "at most one claimed entry per profile" (rows with
-- claimed_profile_id IS NULL are unrestricted). Also serves as the
-- lookup index for "which student row, if any, has this profile
-- claimed it" — Postgres can use a partial index for an `=` lookup,
-- since col = value already implies col IS NOT NULL.
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_claimed_profile_id_unique
  ON students(claimed_profile_id) WHERE claimed_profile_id IS NOT NULL;


-- ─── 5. Row Level Security ───────────────────────────────────────
-- Same pattern as academic_years / semesters / subjects / resources:
--   SELECT               → public (anon)
--   INSERT/UPDATE/DELETE → Admin / Super Admin (is_admin())
-- No owner-based policy — claiming isn't implemented yet; a later
-- phase will need its own RLS carve-out for a claimed student to
-- update their own row.

ALTER TABLE batches  ENABLE ROW LEVEL SECURITY;
ALTER TABLE students ENABLE ROW LEVEL SECURITY;

-- batches policies
DROP POLICY IF EXISTS "batches_select_public" ON batches;
CREATE POLICY "batches_select_public"
  ON batches FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "batches_insert_admin" ON batches;
CREATE POLICY "batches_insert_admin"
  ON batches FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "batches_update_admin" ON batches;
CREATE POLICY "batches_update_admin"
  ON batches FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "batches_delete_admin" ON batches;
CREATE POLICY "batches_delete_admin"
  ON batches FOR DELETE
  USING (is_admin());

-- students policies
DROP POLICY IF EXISTS "students_select_public" ON students;
CREATE POLICY "students_select_public"
  ON students FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "students_insert_admin" ON students;
CREATE POLICY "students_insert_admin"
  ON students FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "students_update_admin" ON students;
CREATE POLICY "students_update_admin"
  ON students FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "students_delete_admin" ON students;
CREATE POLICY "students_delete_admin"
  ON students FOR DELETE
  USING (is_admin());


-- ─── Verify (informational — safe to run) ────────────────────────
-- Uncomment to confirm everything landed correctly:
--
-- SELECT column_name, data_type, is_nullable, column_default
-- FROM   information_schema.columns
-- WHERE  table_name IN ('batches', 'students')
-- ORDER  BY table_name, ordinal_position;
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'public' AND tablename IN ('batches', 'students')
-- ORDER  BY tablename, policyname;
-- -- Expect 4 rows per table: {table}_select_public, {table}_insert_admin,
-- -- {table}_update_admin, {table}_delete_admin.
--
-- -- Confirm a batch with students cannot be deleted (ON DELETE RESTRICT):
-- -- DELETE FROM batches WHERE id = '<a batch id that has students>';
-- -- Expect: ERROR — update or delete on table "batches" violates foreign
-- -- key constraint on students
--
-- -- Confirm two "roll not yet known" students can coexist in one batch:
-- -- INSERT INTO students (batch_id, full_name) VALUES
-- --   ('<batch id>', 'Student A'), ('<batch id>', 'Student B');
-- -- Expect: both succeed (student_roll defaults to NULL, UNIQUE allows it)


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP TABLE IF EXISTS students CASCADE;
-- DROP TABLE IF EXISTS batches  CASCADE;
--
-- =============================================================
-- End of migration 013_batch_and_student_directory.sql
-- =============================================================

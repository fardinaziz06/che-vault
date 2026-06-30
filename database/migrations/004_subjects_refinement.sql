-- =============================================================
-- Migration: 004_subjects_refinement.sql
-- ChE Vault — Subjects Table Refinement
-- =============================================================
-- Applies three targeted changes to the `subjects` table only.
-- No other tables, relationships, or indexes are affected.
--
-- Changes:
--   1. credits       SMALLINT → NUMERIC(3,1)  (supports 1.5, 2.0, 3.0, 4.5 …)
--   2. subject_code  TEXT  (new optional column — distinct from legacy `code`)
--   3. course_type   subject_course_type ENUM  DEFAULT 'Theory'
--
-- Prerequisites:
--   Migration 003_academic_structure.sql must already be applied.
--
-- Run via: Supabase Dashboard → SQL Editor → New Query
-- Safe to re-run: all steps are guarded with IF NOT EXISTS / IF EXISTS.
-- =============================================================


-- ─── 1. credits: SMALLINT → NUMERIC(3,1) ────────────────────────
-- NUMERIC(3,1) stores up to 3 significant digits with 1 decimal
-- place (range: -99.9 … 99.9), which comfortably covers all
-- realistic credit values (0.5 – 9.0) while preserving exactness.
--
-- The existing CHECK (credits > 0) constraint must be dropped and
-- recreated because ALTER COLUMN TYPE does not carry constraints.

-- Drop the old integer CHECK constraint
ALTER TABLE subjects
  DROP CONSTRAINT IF EXISTS subjects_credits_check;

-- Change the column type; any existing SMALLINT values cast cleanly
ALTER TABLE subjects
  ALTER COLUMN credits TYPE NUMERIC(3,1)
    USING credits::NUMERIC(3,1);

-- Re-apply the > 0 check on the new type
ALTER TABLE subjects
  ADD CONSTRAINT subjects_credits_check CHECK (credits > 0);

-- Update column comment
COMMENT ON COLUMN subjects.credits IS
  'Credit hours for this subject (NUMERIC(3,1), e.g. 1.5, 2.0, 3.0, 4.5). Must be > 0.';


-- ─── 2. subject_code: new optional TEXT column ───────────────────
-- A separate, optional course-code field (e.g. "CHE 2101").
-- Kept distinct from the legacy `code` column that already exists
-- in the table from the 003 migration; `code` will be retired once
-- all data is migrated to `subject_code`.
--
-- nullable — not every subject has a known code at creation time.

ALTER TABLE subjects
  ADD COLUMN IF NOT EXISTS subject_code TEXT DEFAULT NULL;

COMMENT ON COLUMN subjects.subject_code IS
  'Optional course code assigned by the department, e.g. "CHE 2101". '
  'Nullable — not all subjects have a known code at creation time.';


-- ─── 3. course_type: ENUM with default 'Theory' ──────────────────
-- Create the enum type (safe to run multiple times).

DO $$ BEGIN
  CREATE TYPE subject_course_type AS ENUM ('Theory', 'Sessional');
EXCEPTION
  WHEN duplicate_object THEN
    RAISE NOTICE 'Type subject_course_type already exists, skipping.';
END $$;

-- Add the column only if it does not already exist.
ALTER TABLE subjects
  ADD COLUMN IF NOT EXISTS course_type subject_course_type
    NOT NULL DEFAULT 'Theory';

COMMENT ON COLUMN subjects.course_type IS
  'Classifies the subject as Theory (lecture-based) or Sessional (lab/project-based). '
  'Defaults to Theory. Uses the subject_course_type ENUM.';

-- Index — useful for filtering by course type in the Vault Console.
CREATE INDEX IF NOT EXISTS idx_subjects_course_type
  ON subjects(course_type);


-- ─── Verify (informational — safe to run) ────────────────────────
-- Uncomment to confirm the final column layout:
--
-- SELECT column_name, data_type, column_default, is_nullable
-- FROM   information_schema.columns
-- WHERE  table_name = 'subjects'
-- ORDER  BY ordinal_position;


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- ALTER TABLE subjects DROP COLUMN IF EXISTS course_type;
-- DROP TYPE  IF EXISTS subject_course_type;
-- ALTER TABLE subjects DROP COLUMN IF EXISTS subject_code;
-- ALTER TABLE subjects DROP CONSTRAINT IF EXISTS subjects_credits_check;
-- ALTER TABLE subjects ALTER COLUMN credits TYPE SMALLINT USING credits::SMALLINT;
-- ALTER TABLE subjects ADD CONSTRAINT subjects_credits_check CHECK (credits > 0);
--
-- =============================================================
-- End of migration 004_subjects_refinement.sql
-- =============================================================

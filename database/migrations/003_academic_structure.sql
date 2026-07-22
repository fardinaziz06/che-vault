-- =============================================================
-- Migration: 003_academic_structure.sql
-- ChE Vault — Academic Database Architecture
-- =============================================================
-- Introduces the three-tier academic hierarchy:
--
--   academic_years
--       └── semesters          (odd / even per year)
--               └── subjects   (courses within a semester)
--
-- This replaces the flat `semesters` + `courses` schema from the
-- original vault.service.js stub. Old tables are left untouched
-- in case a rollback is needed; see the rollback section below.
--
-- Run order: execute this file once against your Supabase project
-- via the SQL editor (Dashboard → SQL Editor → New query).
-- =============================================================


-- ─── 1. academic_years ──────────────────────────────────────────
-- One row per academic year, e.g. "Year 1", "Year 2", …
-- year_number drives display order and maps to the RUET ChE
-- four-year programme.

CREATE TABLE IF NOT EXISTS academic_years (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  year_number SMALLINT    NOT NULL UNIQUE CHECK (year_number BETWEEN 1 AND 6),
  label       TEXT        NOT NULL,           -- e.g. 'Year 1', '1st Year'
  description TEXT,                           -- optional notes
  is_active   BOOLEAN     NOT NULL DEFAULT TRUE,
  display_order SMALLINT  NOT NULL DEFAULT 0, -- manual sort override
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  academic_years IS 'Top-level academic year grouping (Year 1–4 for RUET ChE).';
COMMENT ON COLUMN academic_years.year_number IS 'Numeric year (1-4 for a four-year programme).';
COMMENT ON COLUMN academic_years.label IS 'Human-readable label shown in the UI, e.g. "Year 1".';
COMMENT ON COLUMN academic_years.is_active IS 'Inactive years are hidden from students but kept in the database.';
COMMENT ON COLUMN academic_years.display_order IS 'Overrides year_number sort when non-zero.';


-- ─── 2. semesters ───────────────────────────────────────────────
-- Each academic year has exactly two semesters: Odd and Even.
-- semester_type enforces this binary constraint at the DB level.
-- total_credits is a cached aggregate; kept in sync by the app.

CREATE TABLE IF NOT EXISTS semesters (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  academic_year_id UUID       NOT NULL REFERENCES academic_years(id) ON DELETE CASCADE,
  semester_type   TEXT        NOT NULL CHECK (semester_type IN ('odd', 'even')),
  label           TEXT        NOT NULL,           -- e.g. 'Semester 1', 'Semester 2'
  semester_number SMALLINT    NOT NULL,           -- global 1-8 for RUET ChE
  total_credits   SMALLINT    NOT NULL DEFAULT 0, -- cached sum of subject credits
  description     TEXT,
  is_active       BOOLEAN     NOT NULL DEFAULT TRUE,
  display_order   SMALLINT    NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- Each year can only have one odd and one even semester.
  UNIQUE (academic_year_id, semester_type)
);

COMMENT ON TABLE  semesters IS 'Odd/Even semester within an academic year.';
COMMENT ON COLUMN semesters.semester_type IS '"odd" = first semester of the year, "even" = second.';
COMMENT ON COLUMN semesters.semester_number IS 'Global sequential number across all years (1-8 for RUET ChE).';
COMMENT ON COLUMN semesters.total_credits IS 'Cached sum of active subject credits; recalculated by the app on subject changes.';


-- ─── 3. subjects ────────────────────────────────────────────────
-- Individual courses/subjects within a semester.
-- Designed for full CRUD through the Vault Console without code changes.

CREATE TABLE IF NOT EXISTS subjects (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  semester_id   UUID        NOT NULL REFERENCES semesters(id) ON DELETE CASCADE,
  name          TEXT        NOT NULL,             -- 'Fluid Mechanics'
  code          TEXT,                             -- 'CHE 2101' (optional)
  credits       SMALLINT    NOT NULL DEFAULT 3 CHECK (credits > 0),
  description   TEXT,                             -- optional course notes
  display_order SMALLINT    NOT NULL DEFAULT 0,   -- drag-and-drop sort key
  is_active     BOOLEAN     NOT NULL DEFAULT TRUE,-- soft-delete / hide
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

COMMENT ON TABLE  subjects IS 'Individual subjects/courses within a semester.';
COMMENT ON COLUMN subjects.code IS 'Optional course code, e.g. "CHE 2101".';
COMMENT ON COLUMN subjects.credits IS 'Credit hours for this subject (must be > 0).';
COMMENT ON COLUMN subjects.display_order IS 'Controls UI sort order; managed via Vault Console drag-and-drop.';
COMMENT ON COLUMN subjects.is_active IS 'Soft-delete flag. Inactive subjects are hidden from students.';


-- ─── 4. updated_at triggers ─────────────────────────────────────
-- Auto-update updated_at on every row change.

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DO $$ BEGIN
  CREATE TRIGGER trg_academic_years_updated_at
    BEFORE UPDATE ON academic_years
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_semesters_updated_at
    BEFORE UPDATE ON semesters
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TRIGGER trg_subjects_updated_at
    BEFORE UPDATE ON subjects
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();
EXCEPTION WHEN duplicate_object THEN NULL; END $$;


-- ─── 5. Indexes ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_semesters_academic_year_id
  ON semesters(academic_year_id);

CREATE INDEX IF NOT EXISTS idx_semesters_semester_number
  ON semesters(semester_number);

CREATE INDEX IF NOT EXISTS idx_subjects_semester_id
  ON subjects(semester_id);

CREATE INDEX IF NOT EXISTS idx_subjects_display_order
  ON subjects(semester_id, display_order);

CREATE INDEX IF NOT EXISTS idx_subjects_is_active
  ON subjects(is_active);


-- ─── 6. Row Level Security ───────────────────────────────────────
-- Public read (anon). Write requires admin role (set in app_metadata).
--
-- is_admin() below was previously documented here as a comment only
-- ("assumes ... already exists; if not, create it") rather than an
-- executed statement — every policy in this file (and in 005 and 006,
-- which reuse it) depends on it, so a fresh project applying these
-- migrations in order from an empty database had no file that ever
-- actually created it. Materialized for real as of Milestone 3.2 /
-- 007_profiles_and_role_sync.sql, which added three more dependents
-- (two RLS policies + one trigger) and made that gap worth closing at
-- the source. CREATE OR REPLACE is non-destructive: if your project
-- already has this function (from having run the snippet manually, as
-- the original comment suggested), this changes nothing.

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin')
$$;

COMMENT ON FUNCTION is_admin() IS
  'TRUE for the admin and super_admin roles. Reused (not redefined) by '
  'every later migration''s RLS policies — see 005, 006, and '
  '007_profiles_and_role_sync.sql.';

ALTER TABLE academic_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE semesters      ENABLE ROW LEVEL SECURITY;
ALTER TABLE subjects        ENABLE ROW LEVEL SECURITY;

-- academic_years policies
-- (DROP ... IF EXISTS guards added so this file is actually safe to
-- re-run, as database/README.md already claims — CREATE POLICY alone
-- errors on a second run. Matches the pattern 006 already uses.)
DROP POLICY IF EXISTS "academic_years_select_public" ON academic_years;
CREATE POLICY "academic_years_select_public"
  ON academic_years FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "academic_years_insert_admin" ON academic_years;
CREATE POLICY "academic_years_insert_admin"
  ON academic_years FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "academic_years_update_admin" ON academic_years;
CREATE POLICY "academic_years_update_admin"
  ON academic_years FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "academic_years_delete_admin" ON academic_years;
CREATE POLICY "academic_years_delete_admin"
  ON academic_years FOR DELETE
  USING (is_admin());

-- semesters policies
DROP POLICY IF EXISTS "semesters_select_public" ON semesters;
CREATE POLICY "semesters_select_public"
  ON semesters FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "semesters_insert_admin" ON semesters;
CREATE POLICY "semesters_insert_admin"
  ON semesters FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "semesters_update_admin" ON semesters;
CREATE POLICY "semesters_update_admin"
  ON semesters FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "semesters_delete_admin" ON semesters;
CREATE POLICY "semesters_delete_admin"
  ON semesters FOR DELETE
  USING (is_admin());

-- subjects policies
DROP POLICY IF EXISTS "subjects_select_public" ON subjects;
CREATE POLICY "subjects_select_public"
  ON subjects FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "subjects_insert_admin" ON subjects;
CREATE POLICY "subjects_insert_admin"
  ON subjects FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "subjects_update_admin" ON subjects;
CREATE POLICY "subjects_update_admin"
  ON subjects FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "subjects_delete_admin" ON subjects;
CREATE POLICY "subjects_delete_admin"
  ON subjects FOR DELETE
  USING (is_admin());


-- ─── 7. Seed data — RUET ChE four-year programme ────────────────
-- Seed the four academic years and their eight semesters.
-- Subjects are intentionally left empty; they are managed through
-- the Vault Console at runtime.

INSERT INTO academic_years (year_number, label, description, display_order)
VALUES
  (1, 'Year 1', '1st Year of Chemical Engineering', 1),
  (2, 'Year 2', '2nd Year of Chemical Engineering', 2),
  (3, 'Year 3', '3rd Year of Chemical Engineering', 3),
  (4, 'Year 4', '4th Year of Chemical Engineering', 4)
ON CONFLICT (year_number) DO NOTHING;


-- Semesters: odd = first semester of each year, even = second
-- Semester numbers follow the global RUET sequence: 1, 2, 3, 4, 5, 6, 7, 8

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'odd',  '1st Semester', 1, 1 FROM academic_years ay WHERE ay.year_number = 1
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'even', '2nd Semester', 2, 2 FROM academic_years ay WHERE ay.year_number = 1
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'odd',  '3rd Semester', 3, 1 FROM academic_years ay WHERE ay.year_number = 2
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'even', '4th Semester', 4, 2 FROM academic_years ay WHERE ay.year_number = 2
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'odd',  '5th Semester', 5, 1 FROM academic_years ay WHERE ay.year_number = 3
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'even', '6th Semester', 6, 2 FROM academic_years ay WHERE ay.year_number = 3
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'odd',  '7th Semester', 7, 1 FROM academic_years ay WHERE ay.year_number = 4
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;

INSERT INTO semesters (academic_year_id, semester_type, label, semester_number, display_order)
SELECT ay.id, 'even', '8th Semester', 8, 2 FROM academic_years ay WHERE ay.year_number = 4
ON CONFLICT (academic_year_id, semester_type) DO NOTHING;


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP TABLE IF EXISTS subjects   CASCADE;
-- DROP TABLE IF EXISTS semesters  CASCADE;
-- DROP TABLE IF EXISTS academic_years CASCADE;
-- DROP FUNCTION IF EXISTS set_updated_at CASCADE;
-- DROP FUNCTION IF EXISTS is_admin      CASCADE;
--
-- =============================================================
-- End of migration 003_academic_structure.sql
-- =============================================================

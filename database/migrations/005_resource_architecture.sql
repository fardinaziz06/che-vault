-- =============================================================
-- Migration: 005_resource_architecture.sql
-- ChE Vault — Resource Database Architecture
-- =============================================================
-- Introduces the data layer for academic resources (files):
--
--   categories   (fixed, pre-seeded, system lookup table)
--   resources    (the actual academic files)
--
-- Every resource belongs to exactly:
--   • One Category   — direct FK: resources.category_id
--   • One Subject     — direct FK: resources.subject_id
--   • One Semester    — transitive, via subjects.semester_id
--   • One Academic Year — transitive, via semesters.academic_year_id
--
-- The "one Semester" / "one Academic Year" rules are NOT duplicated
-- as separate columns on `resources`. They are already guaranteed by
-- the existing academic hierarchy from 003_academic_structure.sql:
--
--   academic_years (1) ──< semesters (1) ──< subjects (1) ──< resources
--
-- Because subjects.semester_id and semesters.academic_year_id are both
-- NOT NULL FKs, every resource is transitively pinned to exactly one
-- semester and exactly one academic year the moment it is pinned to a
-- subject. Adding a second, denormalized academic_year_id/semester_id
-- column on `resources` would only create two sources of truth that
-- could drift apart — so this migration intentionally does not do that.
-- (Section 7 adds an optional read-only view for convenient querying
-- across the full chain without that drift risk.)
--
-- This migration ONLY creates database structure. No UI, no upload
-- logic, and no changes to academic_years / semesters / subjects /
-- auth / roles are made here.
--
-- Prerequisites: 003_academic_structure.sql and 004_subjects_refinement.sql
-- must already be applied (subjects table incl. subject_code, plus
-- set_updated_at() and is_admin() must exist).
--
-- Run order: execute this file once against your Supabase project
-- via the SQL editor (Dashboard → SQL Editor → New query).
-- Safe to re-run: every statement below is idempotent.
-- =============================================================


-- ─── 1. categories ──────────────────────────────────────────────
-- Fixed, system-owned lookup table. Pre-seeded with exactly the six
-- categories required by the product spec. There is intentionally
-- NO application-level (or RLS-level — see Section 5) way to add or
-- remove rows here; the six categories are permanent.
--
-- "Archive" is deliberately NOT a row in this table — archiving is
-- represented on the resource itself via is_archive / archive_year
-- (see Section 2), because a resource can be archived AND still be a
-- "Semester Questions" or "Class Notes" item at the same time.

CREATE TABLE IF NOT EXISTS categories (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT        NOT NULL UNIQUE,   -- display label, e.g. 'Class Notes'
  slug          TEXT        NOT NULL UNIQUE,   -- stable code key, e.g. 'class_notes'
  description   TEXT,                          -- optional helper text for the UI
  display_order SMALLINT    NOT NULL DEFAULT 0,-- fixed sort order (1-6)
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT categories_name_not_blank
    CHECK (btrim(name) <> ''),
  CONSTRAINT categories_slug_format
    CHECK (slug ~ '^[a-z0-9_]+$')              -- lower_snake_case only
);

COMMENT ON TABLE  categories IS
  'Fixed system lookup of the 6 resource categories (Books, Class Notes, Lab, '
  'CT Questions, Semester Questions, Provided Copies). Pre-seeded only — no '
  'add/remove functionality exists at the app or RLS layer.';
COMMENT ON COLUMN categories.name  IS 'Human-readable label shown in the UI.';
COMMENT ON COLUMN categories.slug  IS 'Stable lower_snake_case key for code references; never changes.';
COMMENT ON COLUMN categories.display_order IS 'Fixed display order (1-6); not user-reorderable.';


-- ─── 2. resources ───────────────────────────────────────────────
-- One row per uploaded academic file. Upload/storage *behaviour* is
-- out of scope for this milestone — only the structure is created.

CREATE TABLE IF NOT EXISTS resources (
  id            UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  title         TEXT        NOT NULL,
  description   TEXT,                          -- optional

  file_name     TEXT        NOT NULL,           -- original/display file name
  file_type     TEXT        NOT NULL,           -- normalized extension, e.g. 'pdf'
  file_size     BIGINT      NOT NULL,           -- bytes
  storage_path  TEXT        NOT NULL UNIQUE,    -- path inside the Supabase 'resources' bucket

  category_id   UUID        NOT NULL REFERENCES categories(id) ON DELETE RESTRICT,
  subject_id    UUID        NOT NULL REFERENCES subjects(id)   ON DELETE CASCADE,

  uploaded_by   UUID                 REFERENCES auth.users(id) ON DELETE SET NULL,

  upload_date   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),

  is_archive    BOOLEAN     NOT NULL DEFAULT FALSE,
  archive_year  SMALLINT,                       -- calendar year, e.g. 2023; only set when is_archive = TRUE

  is_active     BOOLEAN     NOT NULL DEFAULT TRUE,

  -- ── Validation ──────────────────────────────────────────────
  CONSTRAINT resources_title_not_blank
    CHECK (btrim(title) <> ''),

  CONSTRAINT resources_file_name_not_blank
    CHECK (btrim(file_name) <> ''),

  CONSTRAINT resources_storage_path_not_blank
    CHECK (btrim(storage_path) <> ''),

  -- Keep in sync with config/app.config.js (APP_CONFIG.allowedUploadExtensions)
  -- and config/supabase.config.js (ALLOWED_MIME_TYPES) if that list ever changes.
  CONSTRAINT resources_file_type_check
    CHECK (file_type = lower(file_type) AND file_type IN (
      'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'zip',
      'jpg', 'jpeg', 'png'
    )),

  -- Matches config/app.config.js (APP_CONFIG.maxUploadSizeMB = 25).
  CONSTRAINT resources_file_size_check
    CHECK (file_size > 0 AND file_size <= 26214400),

  -- archive_year, when present, must be a plausible calendar year.
  CONSTRAINT resources_archive_year_range
    CHECK (archive_year IS NULL OR archive_year BETWEEN 2000 AND 2100),

  -- Archive is a flag + year pair, never one without the other.
  CONSTRAINT resources_archive_consistency
    CHECK (
      (is_archive = FALSE AND archive_year IS NULL) OR
      (is_archive = TRUE  AND archive_year IS NOT NULL)
    )
);

COMMENT ON TABLE  resources IS
  'Academic resource files. Each row belongs to exactly one category '
  '(category_id) and exactly one subject (subject_id); semester and '
  'academic year are transitively determined via subjects → semesters → '
  'academic_years. Upload handling is implemented in a later milestone — '
  'this table only defines structure, constraints, and security.';
COMMENT ON COLUMN resources.file_name    IS 'Original/display file name, including extension.';
COMMENT ON COLUMN resources.file_type    IS 'Normalized lowercase file extension (validated against an allow-list).';
COMMENT ON COLUMN resources.file_size    IS 'File size in bytes. Must be > 0 and within the 25MB app upload limit.';
COMMENT ON COLUMN resources.storage_path IS 'Path of the file inside the Supabase "resources" storage bucket. Globally unique.';
COMMENT ON COLUMN resources.category_id  IS 'One of the 6 fixed categories. ON DELETE RESTRICT — a category can never be removed while resources reference it.';
COMMENT ON COLUMN resources.subject_id   IS 'The single subject this resource belongs to. ON DELETE CASCADE — deleting a subject removes its resources (matches academic.service.js#deleteSubject behaviour).';
COMMENT ON COLUMN resources.uploaded_by  IS 'Uploading user. Nullable + ON DELETE SET NULL so resources outlive a deleted account.';
COMMENT ON COLUMN resources.upload_date  IS 'When the file was uploaded. Distinct from updated_at (metadata edits).';
COMMENT ON COLUMN resources.is_archive   IS 'Marks a resource as an archived/past-year item. Archive is a flag, not a category.';
COMMENT ON COLUMN resources.archive_year IS 'Calendar year the archived resource is from (e.g. 2023). NULL unless is_archive = TRUE. Independent of the academic_years (Year 1-4) hierarchy.';
COMMENT ON COLUMN resources.is_active    IS 'Soft-delete / visibility flag, consistent with academic_years / semesters / subjects.';


-- ─── 3. updated_at triggers ──────────────────────────────────────
-- Reuses the shared set_updated_at() function created in
-- 003_academic_structure.sql. Re-declared here (identical body) so
-- this migration is self-contained and safe to inspect on its own.

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER LANGUAGE plpgsql AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_categories_updated_at ON categories;
CREATE TRIGGER trg_categories_updated_at
  BEFORE UPDATE ON categories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_resources_updated_at ON resources;
CREATE TRIGGER trg_resources_updated_at
  BEFORE UPDATE ON resources
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ─── 4. Indexes ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_categories_display_order
  ON categories(display_order);

CREATE INDEX IF NOT EXISTS idx_resources_category_id
  ON resources(category_id);

CREATE INDEX IF NOT EXISTS idx_resources_subject_id
  ON resources(subject_id);

-- Composite index for the most common browse pattern: a subject
-- filtered down to one category (e.g. "Fluid Mechanics → Lab").
CREATE INDEX IF NOT EXISTS idx_resources_subject_category
  ON resources(subject_id, category_id);

CREATE INDEX IF NOT EXISTS idx_resources_uploaded_by
  ON resources(uploaded_by);

CREATE INDEX IF NOT EXISTS idx_resources_is_active
  ON resources(is_active);

CREATE INDEX IF NOT EXISTS idx_resources_is_archive
  ON resources(is_archive);

-- Partial index — archive_year is NULL for the vast majority of rows
-- (only archived resources have it set), so a partial index keeps it small.
CREATE INDEX IF NOT EXISTS idx_resources_archive_year
  ON resources(archive_year) WHERE archive_year IS NOT NULL;

-- Supports "recent uploads" listings (newest first).
CREATE INDEX IF NOT EXISTS idx_resources_upload_date
  ON resources(upload_date DESC);


-- ─── 5. Row Level Security ───────────────────────────────────────
-- Resources follow the exact same pattern as academic_years /
-- semesters / subjects in 003_academic_structure.sql:
--   SELECT            → public (anon)
--   INSERT/UPDATE/DELETE → Admin / Super Admin (is_admin())
--
-- Categories are intentionally different: SELECT is public, but there
-- are NO insert/update/delete policies at all. With RLS enabled and
-- no permissive policy for a given command, Postgres denies that
-- command outright for every role (including admin/super_admin via
-- the anon/authenticated API). This is the DB-level enforcement of
-- "Do NOT create functionality to add or remove categories" — even a
-- future UI bug could not insert/delete a category through the API.
-- (A service-role key, or running SQL directly in the dashboard,
-- still bypasses RLS — this protects the application surface, not a
-- super-user migration console.)

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources  ENABLE ROW LEVEL SECURITY;

-- categories: read-only for everyone, no write policies whatsoever.
DROP POLICY IF EXISTS "categories_select_public" ON categories;
CREATE POLICY "categories_select_public"
  ON categories FOR SELECT USING (TRUE);

-- resources: public read, admin-only writes.
DROP POLICY IF EXISTS "resources_select_public" ON resources;
CREATE POLICY "resources_select_public"
  ON resources FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "resources_insert_admin" ON resources;
CREATE POLICY "resources_insert_admin"
  ON resources FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "resources_update_admin" ON resources;
CREATE POLICY "resources_update_admin"
  ON resources FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "resources_delete_admin" ON resources;
CREATE POLICY "resources_delete_admin"
  ON resources FOR DELETE
  USING (is_admin());


-- ─── 6. Seed data — the 6 fixed categories ───────────────────────

INSERT INTO categories (name, slug, description, display_order) VALUES
  ('Books',              'books',              'Textbooks and reference books',                 1),
  ('Class Notes',        'class_notes',        'Lecture notes and in-class materials',          2),
  ('Lab',                'lab',                'Lab manuals, sheets, and lab reports',           3),
  ('CT Questions',       'ct_questions',       'Class test question papers',                     4),
  ('Semester Questions',  'semester_questions', 'Semester final examination question papers',     5),
  ('Provided Copies',    'provided_copies',    'Copies provided directly by course teachers',    6)
ON CONFLICT (slug) DO NOTHING;


-- ─── 7. Optional convenience view (read-only, not required) ──────
-- Joins a resource to its category, subject, semester, and academic
-- year in one query. Nothing here changes the base tables — it exists
-- purely so a future page/service can fetch the full "belongs to
-- exactly one of each" context without four round-trips.
--
-- security_invoker = on is important on Supabase: without it, a view
-- created by the table owner can silently bypass the RLS policies of
-- the underlying tables for every caller. With it, the view enforces
-- the same RLS as querying the tables directly.

CREATE OR REPLACE VIEW resources_with_context
WITH (security_invoker = on) AS
SELECT
  r.id,
  r.title,
  r.description,
  r.file_name,
  r.file_type,
  r.file_size,
  r.storage_path,
  r.uploaded_by,
  r.upload_date,
  r.updated_at,
  r.is_archive,
  r.archive_year,
  r.is_active,

  c.id          AS category_id,
  c.name        AS category_name,
  c.slug        AS category_slug,

  s.id          AS subject_id,
  s.name        AS subject_name,
  s.subject_code,

  sem.id        AS semester_id,
  sem.label     AS semester_label,
  sem.semester_number,

  ay.id         AS academic_year_id,
  ay.label      AS academic_year_label,
  ay.year_number AS academic_year_number

FROM resources r
JOIN categories     c   ON c.id   = r.category_id
JOIN subjects       s   ON s.id   = r.subject_id
JOIN semesters       sem ON sem.id = s.semester_id
JOIN academic_years  ay  ON ay.id  = sem.academic_year_id;

COMMENT ON VIEW resources_with_context IS
  'Read-only convenience view: a resource joined to its category, subject, '
  'semester, and academic year. Optional — not required by the schema, safe '
  'to drop. Uses security_invoker so it always respects the RLS policies of '
  'the underlying tables.';


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP VIEW    IF EXISTS resources_with_context;
-- DROP TABLE   IF EXISTS resources   CASCADE;
-- DROP TABLE   IF EXISTS categories  CASCADE;
--
-- =============================================================
-- End of migration 005_resource_architecture.sql
-- =============================================================

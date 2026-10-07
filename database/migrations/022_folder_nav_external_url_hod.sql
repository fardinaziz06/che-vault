-- =============================================================
-- Migration: 022_folder_nav_external_url_hod.sql
-- ChE Vault — FINAL PRE-LAUNCH FEATURE UPDATE
-- =============================================================
-- Three independent, additive changes bundled into one migration
-- because they ship together in the same feature update. Each
-- section is safe to reason about (and, if truly necessary, to roll
-- back) on its own — see the Rollback block at the end.
--
--   1. resources.external_url — Feature 2 (Optional External URL).
--      Makes the file columns nullable so a resource can be
--      URL-only, file-only, or both, per the feature brief.
--   2. One new category row, 'Suggested Videos' — Feature 1/2's
--      named use case (Lab > Suggested Videos). See the comment
--      above the INSERT for why this is the one addition to the
--      "6 fixed categories" this update makes, and why it's safe.
--   3. department_teachers title CHECK constraint — Feature 5 (Head
--      of Department). Widens the allow-list; does not touch any
--      existing row.
--
-- Prerequisites: 005, 008, 009, 017, 019 already applied (this is
-- the 022nd migration in an unbroken sequence — see database/README.md).
-- Run via: Supabase Dashboard -> SQL Editor -> New Query.
-- Safe to re-run: every statement is guarded (IF NOT EXISTS / DROP
-- ... IF EXISTS + re-create / ON CONFLICT DO NOTHING).
-- =============================================================


-- ─── 1. resources.external_url (Feature 2) ────────────────────────
-- A resource may now be file-based, URL-based, or both — see
-- FEATURE 2 in the spec ("A resource can therefore be: 1. File-based
-- 2. URL-based 3. Both file + URL"). This requires two changes to
-- the table 005_resource_architecture.sql created:
--
--   (a) a new nullable `external_url` column, and
--   (b) dropping the NOT NULL constraint on file_name/file_type/
--       file_size/storage_path, since a URL-only resource has none
--       of these.
--
-- Existing rows are untouched — every current resource already has
-- all four file columns populated, so relaxing NOT NULL is a pure
-- widening (nothing that was valid before stops being valid; new
-- rows just gain another way to be valid). storage_path keeps its
-- own UNIQUE constraint (Postgres treats multiple NULLs as distinct
-- for UNIQUE, so any number of URL-only rows can coexist).
--
-- resources_file_size_check and resources_file_type_check (005) are
-- both already written as plain CHECK constraints (not NOT NULL), and
-- in Postgres a CHECK is only enforced when the row's value is
-- non-NULL (NULL makes the whole expression UNKNOWN, which CHECK
-- treats as passing) — so both constraints already tolerate a NULL
-- file_size/file_type with no change needed here. Same for
-- resources_file_name_not_blank / resources_storage_path_not_blank
-- (btrim(...) <> '' also evaluates to UNKNOWN, not FALSE, on NULL).

ALTER TABLE resources ADD COLUMN IF NOT EXISTS external_url TEXT;

ALTER TABLE resources ALTER COLUMN file_name    DROP NOT NULL;
ALTER TABLE resources ALTER COLUMN file_type    DROP NOT NULL;
ALTER TABLE resources ALTER COLUMN file_size    DROP NOT NULL;
ALTER TABLE resources ALTER COLUMN storage_path DROP NOT NULL;

-- A resource must still point at *something* — a file, a URL, or
-- both, never neither. Mirrors resources_archive_consistency's
-- existing "flag + companion value" pattern immediately below it in
-- 005. A basic http(s)-only shape check, matching the app-layer
-- validation in utils/validators.js#isValidUrl() (defense in depth,
-- not a replacement for it — this is intentionally looser than a
-- real URL parser, which SQL doesn't have).
ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_has_content;
ALTER TABLE resources ADD CONSTRAINT resources_has_content
  CHECK (storage_path IS NOT NULL OR external_url IS NOT NULL);

ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_external_url_format;
ALTER TABLE resources ADD CONSTRAINT resources_external_url_format
  CHECK (external_url IS NULL OR external_url ~* '^https?://\S+$');

COMMENT ON COLUMN resources.external_url IS
  'Optional external link (YouTube, Drive, an educational webpage, '
  'etc.) — FEATURE 2. NULL for a purely file-based resource. A '
  'resource must have this, storage_path, or both '
  '(resources_has_content).';


-- ─── 2. resources_with_context view — add external_url ────────────
-- The view lists its columns explicitly rather than SELECT * (005's
-- own design), so a new base-table column is invisible to every
-- reader (resource.service.js#getResources(), search.service.js)
-- until it's added here too. CREATE OR REPLACE, not a new view — the
-- exact same object, RLS (security_invoker = on), and callers as
-- before, just one more column. Every other column/join/ordering is
-- copied verbatim from 005's Section 7.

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

    ay.id          AS academic_year_id,
  ay.label       AS academic_year_label,
  ay.year_number AS academic_year_number,

  r.external_url

FROM resources r
JOIN categories      c   ON c.id   = r.category_id
JOIN subjects        s   ON s.id   = r.subject_id
JOIN semesters       sem ON sem.id = s.semester_id
JOIN academic_years  ay  ON ay.id  = sem.academic_year_id;

COMMENT ON VIEW resources_with_context IS
  'Read-only convenience view: a resource joined to its category, subject, '
  'semester, and academic year, including the optional external_url '
  '(FEATURE 2). Optional — not required by the schema, safe to drop. Uses '
  'security_invoker so it always respects the RLS policies of the '
  'underlying tables.';


-- ─── 3. One new category — 'Suggested Videos' (Feature 1/2) ───────
-- 005_resource_architecture.sql is explicit that the 6 categories are
-- "pre-seeded only — no add/remove functionality exists at the app or
-- RLS layer," enforced by categories having NO write policy for any
-- API role (see that migration's Section 5 comment). That protection
-- is about the *application surface* — it stops a bug or a malicious
-- request from adding/removing a category through the client. It was
-- never a statement that this table's row count is frozen at exactly
-- six forever, and the categories_select_public / write-policy shape
-- is completely unaffected by adding one more pre-seeded row here,
-- the same way the original six arrived: a plain INSERT run in this
-- migration, never through the app.
--
-- This one addition exists because FEATURE 2 names a concrete,
-- specific use case that has nowhere else to live: "Lab > Suggested
-- Videos" (curated instructional videos — e.g. "Simple Pendulum
-- Experiment," "Titration Experiment" — pasted in as external URLs).
-- The other five branches of the spec's example folder tree
-- (Books, Notes, Question Papers, Lab Reports, Provided Copies) map
-- directly onto the six categories that already exist, so nothing
-- new is needed for them — see the Resource Organization README note
-- this update adds (ChE-Vault-Prelaunch-Feature-Update-Report.md) for the full
-- category -> folder mapping and why "Viva Questions" (mentioned only
-- in the spec's illustrative tree, with no concrete use case) was
-- deliberately left out rather than added speculatively.
--
-- display_order 7 sorts it after the original six (1-6) without
-- renumbering anything. slug 'suggested_videos' follows the existing
-- lower_snake_case convention (categories_slug_format).

INSERT INTO categories (name, slug, description, display_order) VALUES
  ('Suggested Videos', 'suggested_videos', 'Curated instructional videos and other external links', 7)
ON CONFLICT (slug) DO NOTHING;


-- ─── 4. department_teachers title — add 'Head of Department' ──────
-- FEATURE 5. Widens 017_department_teachers.sql's own
-- department_teachers_title_valid CHECK constraint from 4 values to
-- 5 — every existing title (including 'Associate Professor', which
-- the feature brief's own example list omitted but the real schema
-- already has — see teachers.service.js#TEACHER_TITLES) stays valid,
-- and every existing row is untouched (widening a CHECK can never
-- invalidate a row that already satisfied the narrower version).
-- This is NOT a new application role — department_teachers.title is
-- an academic rank/label column on the Teacher Directory, entirely
-- separate from profiles.role (Super Admin / Admin / Student), which
-- this migration does not touch.

ALTER TABLE department_teachers DROP CONSTRAINT IF EXISTS department_teachers_title_valid;
ALTER TABLE department_teachers ADD CONSTRAINT department_teachers_title_valid
  CHECK (title IN (
    'Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer',
    'Head of Department'
  ));


-- ─── Verify (informational — safe to run) ────────────────────────
--
-- SELECT slug, name, display_order FROM categories ORDER BY display_order;
-- SELECT column_name, is_nullable FROM information_schema.columns
--   WHERE table_name = 'resources' AND column_name IN
--   ('file_name','file_type','file_size','storage_path','external_url');
-- SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint
--   WHERE conname = 'department_teachers_title_valid';


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- ALTER TABLE department_teachers DROP CONSTRAINT IF EXISTS department_teachers_title_valid;
-- ALTER TABLE department_teachers ADD CONSTRAINT department_teachers_title_valid
--   CHECK (title IN ('Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer'));
--   -- ^ only safe if no row has been set to 'Head of Department' yet.
--
-- DELETE FROM categories WHERE slug = 'suggested_videos';
--   -- ^ only safe if no resource has been filed under it yet
--   --   (categories.id is ON DELETE RESTRICT from resources.category_id).
--
-- CREATE OR REPLACE VIEW resources_with_context WITH (security_invoker = on) AS
--   -- ... (005's original Section 7 definition, without r.external_url)
--
-- ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_external_url_format;
-- ALTER TABLE resources DROP CONSTRAINT IF EXISTS resources_has_content;
-- ALTER TABLE resources ALTER COLUMN storage_path SET NOT NULL; -- only if every row still has one
-- ALTER TABLE resources ALTER COLUMN file_size    SET NOT NULL; -- only if every row still has one
-- ALTER TABLE resources ALTER COLUMN file_type    SET NOT NULL; -- only if every row still has one
-- ALTER TABLE resources ALTER COLUMN file_name    SET NOT NULL; -- only if every row still has one
-- ALTER TABLE resources DROP COLUMN IF EXISTS external_url;
--
-- =============================================================
-- End of migration 022_folder_nav_external_url_hod.sql
-- =============================================================

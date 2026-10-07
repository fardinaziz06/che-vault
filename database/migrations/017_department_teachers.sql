-- =============================================================
-- Migration: 017_department_teachers.sql
-- ChE Vault — UI Polish: Department Teacher Directory
-- =============================================================
-- Adds the Department Teacher Directory (spec §12): a public listing
-- at /pages/teachers and an Admin/Super Admin manager at
-- /admin/teachers, both new this phase — see services/teachers.
-- service.js, pages/teachers/index.html, and pages/admin/
-- AdminTeachersPage.js.
--
-- Deliberately minimal, per this phase's own brief ("do not add
-- unnecessary teacher metadata"): name, email, photo, title only —
-- no research interests, publications, office location, phone, or
-- biography. `title` is a closed set of 4 academic ranks (spec §12),
-- enforced with a CHECK rather than a lookup table — four fixed
-- values with no attributes of their own don't earn a table any more
-- than Academic Years/Semesters' fixed structure does.
--
-- `photo_url` is a plain external URL (TEXT), not a Storage upload —
-- the spec's own column name ("photo URL") and this phase's storage
-- work being scoped to Branding (database/migrations/
-- 016_app_settings.sql) rather than a third bucket for a simple
-- directory both point the same way; an admin pastes a URL to an
-- already-hosted photo rather than this app hosting a third kind of
-- image asset.
--
-- RLS follows the exact is_admin() / is_super_admin() pattern every
-- other table in this project already uses (003, 006) — public read,
-- Admin/Super Admin write, no new permission system, no new
-- authentication mechanism.
--
-- Run order: after 016_app_settings.sql. Safe to re-run — every
-- statement below is idempotent. Adds no seed rows — an empty
-- directory (public page shows its own empty state; spec §12 doesn't
-- ask for sample teachers, and inventing any would be exactly the
-- "fake/demo content" this whole phase's brief prohibits).
-- =============================================================


-- ─── 1. department_teachers ───────────────────────────────────────

CREATE TABLE IF NOT EXISTS department_teachers (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name            TEXT NOT NULL,
  email           TEXT NOT NULL,
  photo_url       TEXT,
  title           TEXT NOT NULL,
  display_order   INTEGER NOT NULL DEFAULT 0,
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT department_teachers_name_not_blank  CHECK (btrim(name)  <> ''),
  CONSTRAINT department_teachers_email_not_blank CHECK (btrim(email) <> ''),
  CONSTRAINT department_teachers_title_valid CHECK (
    title IN ('Professor', 'Associate Professor', 'Assistant Professor', 'Lecturer')
  )
);

COMMENT ON TABLE department_teachers IS
  'Department Teacher Directory (UI Polish phase, spec §12). Public read at '
  '/pages/teachers, Admin/Super Admin CRUD at /admin/teachers via '
  'services/teachers.service.js. Deliberately minimal — see this migration''s '
  'own header for why no further fields exist.';

COMMENT ON COLUMN department_teachers.photo_url IS
  'Plain external image URL, or NULL — not a Storage upload. See this '
  'migration''s header for why.';
COMMENT ON COLUMN department_teachers.title IS
  'One of exactly 4 fixed academic ranks — see the CHECK constraint above. '
  'Not a foreign key: 4 fixed values with no attributes of their own don''t '
  'earn a lookup table.';
COMMENT ON COLUMN department_teachers.display_order IS
  'Manual admin-controlled ordering for the public directory, same convention '
  'as categories.display_order / subjects.display_order.';
COMMENT ON COLUMN department_teachers.is_active IS
  'Same convention as subjects.is_active / batches.is_active: an inactive '
  'teacher is hidden from the public directory''s default (activeOnly) view '
  'without deleting their row.';

-- No seed rows — see this migration's header.

DROP TRIGGER IF EXISTS trg_department_teachers_updated_at ON department_teachers;
CREATE TRIGGER trg_department_teachers_updated_at
  BEFORE UPDATE ON department_teachers
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- Directory-order listing is this table's only real query pattern
-- (services/teachers.service.js#getTeachers()) — one supporting index,
-- matching the "no index without a confirmed access pattern"
-- precedent already set for gallery_memories (015).
CREATE INDEX IF NOT EXISTS idx_department_teachers_display_order
  ON department_teachers (display_order, name);


-- ─── 2. Row Level Security ────────────────────────────────────────

ALTER TABLE department_teachers ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "department_teachers_select_public" ON department_teachers;
CREATE POLICY "department_teachers_select_public"
  ON department_teachers FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "department_teachers_insert_admin" ON department_teachers;
CREATE POLICY "department_teachers_insert_admin"
  ON department_teachers FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "department_teachers_update_admin" ON department_teachers;
CREATE POLICY "department_teachers_update_admin"
  ON department_teachers FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "department_teachers_delete_admin" ON department_teachers;
CREATE POLICY "department_teachers_delete_admin"
  ON department_teachers FOR DELETE
  USING (is_admin());


-- ─── 3. Verify (informational — safe to run) ──────────────────────
--
-- SELECT * FROM department_teachers ORDER BY display_order, name;
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'public' AND tablename = 'department_teachers'
-- ORDER  BY policyname;


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP POLICY IF EXISTS "department_teachers_delete_admin" ON department_teachers;
-- DROP POLICY IF EXISTS "department_teachers_update_admin" ON department_teachers;
-- DROP POLICY IF EXISTS "department_teachers_insert_admin" ON department_teachers;
-- DROP POLICY IF EXISTS "department_teachers_select_public" ON department_teachers;
-- DROP INDEX IF EXISTS idx_department_teachers_display_order;
-- DROP TRIGGER IF EXISTS trg_department_teachers_updated_at ON department_teachers;
-- DROP TABLE IF EXISTS department_teachers;

-- =============================================================
-- Migration: 024_alumni_directory.sql
-- ChE Vault — Alumni Directory + "anyone can view" people directories
-- =============================================================
-- Adds the Alumni Directory: a public listing at /pages/alumni and an
-- Admin/Super Admin manager at /admin/alumni — see services/alumni.
-- service.js, pages/alumni/, and pages/admin/AdminAlumniPage.js.
--
-- DESIGN
--   Alumni is its own table, deliberately NOT a flag on `students` and
--   NOT linked to `batches`. Students are current, claim-able directory
--   rows tied to an admission batch and to onboarding requests; alumni
--   are graduates whose information (position, organization, higher
--   studies, ...) evolves independently. There is no alumni role:
--   alumni are plain public directory entries managed by Admin/Super
--   Admin, exactly like department_teachers (017) — no account, no
--   claiming, no new permission tier.
--
--   `graduation_year` is the alumnus' batch / graduation year (one
--   value — the spec's "Batch/graduation year"). Every other field is
--   optional and stored as NULL when unknown (never as ''), the same
--   "unknown is represented exactly one way" rule students.student_roll
--   uses (013).
--
-- WHO CAN DO WHAT
--   SELECT               -> everyone, including signed-out visitors, sees
--                           ACTIVE alumni; Admin / Super Admin also see
--                           inactive ones (they manage them)
--   INSERT/UPDATE/DELETE -> Admin / Super Admin (is_admin(), 003/007)
--   Nobody gains any capability by being an alumnus.
--
-- "ANYONE CAN VIEW" FOR STUDENTS / TEACHERS / ALUMNI (Section 5)
--   students, batches and department_teachers already have a public
--   SELECT policy (013, 017). Section 5 re-creates those policies under
--   the same names, idempotently, so a live project whose policies have
--   drifted ends up in the intended state: guests can browse every
--   directory and open any profile. Write policies are NOT touched.
--
-- EXPLICIT GRANTS (Section 3) — IMPORTANT
--   Supabase is switching new `public` tables to "not exposed to the
--   Data API unless explicitly granted" (new projects from 2026-05-30;
--   all existing projects on 2026-10-30). Existing tables keep their
--   current grants, but a NEW table like `alumni` would then be
--   unreachable from supabase-js — for guests and admins alike — until
--   granted. The grants below are the reviewable, explicit form of
--   what the old default did implicitly; they are harmless on projects
--   still using the old default. RLS remains the actual row-level gate.
--
-- Prerequisites: 003 (set_updated_at(), is_admin()), 006 (storage
-- helpers), 013 (students/batches), 017/018 (teachers, photo buckets).
-- Independent of 019–023 (including the known-broken 023 view).
--
-- Run order: after 023. Safe to re-run — every statement is idempotent.
-- Adds no seed rows: the directory starts genuinely empty.
-- =============================================================


-- ─── 1. alumni ────────────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS alumni (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),

  full_name        TEXT        NOT NULL,
  graduation_year  SMALLINT    NOT NULL,          -- batch / graduation year, e.g. 2021

  current_position TEXT,                          -- e.g. 'Process Engineer'
  organization     TEXT,                          -- company / institution
  specialization   TEXT,                          -- field, e.g. 'Process Simulation'
  location         TEXT,                          -- e.g. 'Dhaka, Bangladesh'
  higher_studies   TEXT,                          -- e.g. 'MSc, Chemical Engineering — BUET'
  profile_url      TEXT,                          -- LinkedIn / professional / social link
  bio              TEXT,                          -- short biography / extra information

  photo_path       TEXT,                          -- path inside the 'alumni-photos' bucket (Section 4)

  is_active        BOOLEAN     NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT alumni_full_name_not_blank
    CHECK (btrim(full_name) <> ''),

  CONSTRAINT alumni_graduation_year_range
    CHECK (graduation_year BETWEEN 1960 AND 2100),

  -- Optional text is either NULL or non-blank — never ''.
  CONSTRAINT alumni_optional_text_not_blank CHECK (
        (current_position IS NULL OR btrim(current_position) <> '')
    AND (organization     IS NULL OR btrim(organization)     <> '')
    AND (specialization   IS NULL OR btrim(specialization)   <> '')
    AND (location         IS NULL OR btrim(location)         <> '')
    AND (higher_studies   IS NULL OR btrim(higher_studies)   <> '')
    AND (bio              IS NULL OR btrim(bio)              <> '')
    AND (photo_path       IS NULL OR btrim(photo_path)       <> '')
  ),

  -- profile_url becomes an <a href> on the public page, so only http(s)
  -- may ever be stored — a javascript:/data: value can never reach it,
  -- whoever writes the row.
  CONSTRAINT alumni_profile_url_http
    CHECK (profile_url IS NULL OR profile_url ~* '^https?://[^[:space:]]+$')
);

COMMENT ON TABLE alumni IS
  'Alumni Directory. Public read at /pages/alumni, Admin/Super Admin CRUD at '
  '/admin/alumni via services/alumni.service.js. Independent of students/batches '
  '(see this migration''s header). No alumni role exists — plain directory rows.';
COMMENT ON COLUMN alumni.graduation_year IS
  'The alumnus'' batch / graduation year (one value). Range 1960-2100.';
COMMENT ON COLUMN alumni.profile_url IS
  'Optional professional/social link. http(s) only — enforced by alumni_profile_url_http.';
COMMENT ON COLUMN alumni.photo_path IS
  'Path of this alumnus'' photo inside the ''alumni-photos'' Storage bucket, or NULL. '
  'Resolved to a public URL by services/alumni.service.js.';
COMMENT ON COLUMN alumni.is_active IS
  'An inactive alumnus is hidden from everyone except Admin/Super Admin (enforced '
  'by RLS, not just the UI) without deleting the row.';

DROP TRIGGER IF EXISTS trg_alumni_updated_at ON alumni;
CREATE TRIGGER trg_alumni_updated_at
  BEFORE UPDATE ON alumni
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- The directory's only real query: newest batch first, then by name
-- (services/alumni.service.js#getAlumni()).
CREATE INDEX IF NOT EXISTS idx_alumni_graduation_year_name
  ON alumni (graduation_year DESC, full_name);


-- ─── 2. Row Level Security ────────────────────────────────────────

ALTER TABLE alumni ENABLE ROW LEVEL SECURITY;

-- Everyone (anon included) may view an ACTIVE alumnus and open their
-- profile. Unlike students/teachers, where "inactive" is only a
-- query-layer display filter, the inactive rule is enforced here too:
-- alumni rows hold personal details (employer, location), so an
-- unpublished record must not stay readable through the REST API.
-- Admins keep full visibility so the manager can list and reactivate.
DROP POLICY IF EXISTS "alumni_select_public" ON alumni;
CREATE POLICY "alumni_select_public"
  ON alumni FOR SELECT
  USING (is_active OR is_admin());

DROP POLICY IF EXISTS "alumni_insert_admin" ON alumni;
CREATE POLICY "alumni_insert_admin"
  ON alumni FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "alumni_update_admin" ON alumni;
CREATE POLICY "alumni_update_admin"
  ON alumni FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "alumni_delete_admin" ON alumni;
CREATE POLICY "alumni_delete_admin"
  ON alumni FOR DELETE
  USING (is_admin());


-- ─── 3. Explicit grants (see header) ──────────────────────────────
-- Guarded so the file also runs on a plain Postgres without Supabase's
-- roles (e.g. a local test database) instead of failing on a missing role.

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    GRANT SELECT ON TABLE alumni TO anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    -- Everyone signed in may READ; only admins pass RLS for the writes.
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE alumni TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE alumni TO service_role;
  END IF;
END
$$;


-- ─── 4. Storage: alumni-photos bucket + policies ──────────────────
-- Same shape as 'teacher-photos' (018): public bucket (photos are
-- meant for every visitor, guests included), 5 MB, static-image MIME
-- allow-list, Admin/Super Admin write only. 006's bucket-agnostic
-- "storage_full_access_super_admin" already covers Super Admin.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'alumni-photos',
  'alumni-photos',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public              = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "alumni_photos_bucket_select_all" ON storage.objects;
CREATE POLICY "alumni_photos_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'alumni-photos');

DROP POLICY IF EXISTS "alumni_photos_bucket_insert_admin" ON storage.objects;
CREATE POLICY "alumni_photos_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'alumni-photos' AND is_admin());

DROP POLICY IF EXISTS "alumni_photos_bucket_update_admin" ON storage.objects;
CREATE POLICY "alumni_photos_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'alumni-photos' AND is_admin())
  WITH CHECK (bucket_id = 'alumni-photos' AND is_admin());

DROP POLICY IF EXISTS "alumni_photos_bucket_delete_admin" ON storage.objects;
CREATE POLICY "alumni_photos_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'alumni-photos' AND is_admin());


-- ─── 5. "Anyone can view": students, batches, teachers, photos ────
-- Re-asserts the public read policies of the three people directories
-- under their ORIGINAL names (013, 017, 018) — a no-op where they are
-- already correct, a repair where they drifted. SELECT only: the
-- admin-only write policies of those tables are not touched.

DROP POLICY IF EXISTS "batches_select_public" ON batches;
CREATE POLICY "batches_select_public"
  ON batches FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "students_select_public" ON students;
CREATE POLICY "students_select_public"
  ON students FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "department_teachers_select_public" ON department_teachers;
CREATE POLICY "department_teachers_select_public"
  ON department_teachers FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "student_avatars_bucket_select_all" ON storage.objects;
CREATE POLICY "student_avatars_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'student-avatars');

DROP POLICY IF EXISTS "teacher_photos_bucket_select_all" ON storage.objects;
CREATE POLICY "teacher_photos_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'teacher-photos');

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    GRANT SELECT ON TABLE students, batches, department_teachers TO anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT ON TABLE students, batches, department_teachers TO authenticated;
  END IF;
END
$$;


-- ─── 6. Verify (informational — safe to run) ──────────────────────
--
-- SELECT policyname, cmd, roles, qual, with_check
-- FROM   pg_policies
-- WHERE  (schemaname = 'public'  AND tablename IN ('alumni','students','batches','department_teachers'))
--    OR  (schemaname = 'storage' AND policyname LIKE 'alumni_photos_%')
-- ORDER  BY tablename, policyname;
--
-- -- Guests can read: as the anon role this returns rows (or an empty set), never an error:
-- --   SET ROLE anon;  SELECT count(*) FROM alumni;  RESET ROLE;
-- -- Guests cannot write: this must fail with a permission / RLS error:
-- --   SET ROLE anon;  INSERT INTO alumni (full_name, graduation_year) VALUES ('x', 2020);


-- ─── Rollback (reference only — do NOT run unless reverting) ──────
--
-- DROP POLICY IF EXISTS "alumni_photos_bucket_delete_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "alumni_photos_bucket_update_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "alumni_photos_bucket_insert_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "alumni_photos_bucket_select_all"   ON storage.objects;
-- DELETE FROM storage.buckets WHERE id = 'alumni-photos';   -- empty the bucket first
-- DROP TABLE IF EXISTS alumni;
-- (Section 5 only re-asserts existing public-read policies; nothing to roll back.)

-- =============================================================
-- End of migration 024_alumni_directory.sql
-- =============================================================

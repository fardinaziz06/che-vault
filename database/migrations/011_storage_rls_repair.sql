-- =============================================================
-- Migration: 011_storage_rls_repair.sql
-- ChE Vault — Milestone 3.3.9: Storage RLS Repair
-- =============================================================
-- Root cause (confirmed by a read-only investigation before any code
-- in this milestone was touched, then verified against 003/006/007/
-- 008 directly): is_admin() was only ever documented as a *comment*
-- in 003_academic_structure.sql until Milestone 3.2
-- (007_profiles_and_role_sync.sql) materialized it for real,
-- retroactively, inside that same file rather than as a new
-- migration — see database/README.md's "Fixed in Milestone 3.2" note.
--
-- Every CREATE POLICY statement in 006_storage_architecture.sql calls
-- is_admin() in its USING / WITH CHECK clause, and Postgres resolves
-- that reference at CREATE POLICY time, not at first use. So if 006
-- was ever run against a live project before 003's retroactive fix
-- landed, all 5 of its CREATE POLICY statements failed at creation —
-- consistent with a live `pg_policies` query for storage.objects
-- returning zero rows, while the bucket itself still exists and is
-- public (008_config_consolidation.sql performs its own, independent
-- bucket upsert, unrelated to RLS — that's why the bucket can be
-- present even when the policies never landed).
--
-- This migration does not change any table schema and does not touch
-- academic_years / semesters / subjects / categories / resources, and
-- it does not edit 003 or 006 in place — it re-ships exactly what 006
-- already specifies (plus 008's later MIME widening — see Section 3)
-- as a new, standalone file that's safe to run no matter what
-- partially applied on this project before:
--   1. Re-creates is_admin() and is_super_admin() (CREATE OR REPLACE —
--      a no-op if both already exist correctly, and the actual fix if
--      is_admin() is still missing on this project).
--   2. Re-asserts the "resources" bucket config.
--   3. Re-creates all 5 Row Level Security policies on
--      storage.objects (DROP POLICY IF EXISTS + CREATE POLICY, the
--      same idempotent pattern every other migration in this project
--      already uses).
--
-- Run order: after 003_academic_structure.sql,
-- 005_resource_architecture.sql, 006_storage_architecture.sql, and
-- 008_config_consolidation.sql — though, unlike those files, this one
-- does not actually depend on any of them having successfully applied
-- first; it's written to be correct from an empty "no storage policies
-- yet" state, or as a plain no-op re-run on a project where 006 and
-- 008 already fully succeeded. Safe to re-run any number of times.
-- =============================================================


-- ─── 1. is_admin() ────────────────────────────────────────────────
-- Identical to the function now materialized in
-- 003_academic_structure.sql. Re-declared here (not just referenced)
-- so this migration is fully self-contained — see this file's header
-- for why a project's live copy of 003 might predate that fix.

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin')
$$;

COMMENT ON FUNCTION is_admin() IS
  'TRUE for the admin and super_admin roles. Reused (not redefined) by '
  'every later migration''s RLS policies — see 005, 006, 010, and '
  '007_profiles_and_role_sync.sql.';


-- ─── 2. is_super_admin() ──────────────────────────────────────────
-- Identical to 006_storage_architecture.sql's own definition —
-- re-declared here for the same self-containment reason as
-- is_admin() above.

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin'
$$;

COMMENT ON FUNCTION is_super_admin() IS
  'TRUE only for the super_admin role. Used by Storage RLS policies to '
  'grant unrestricted (full-access) object permissions, distinct from '
  'is_admin() which is "admin or above" and is scoped to the resources '
  'bucket only for storage purposes (see Section 4).';


-- ─── 3. The "resources" bucket ────────────────────────────────────
-- Same bucket upsert as 006_storage_architecture.sql, EXCEPT the
-- allowed_mime_types array below is the 11-type list
-- 008_config_consolidation.sql already widened it to (doc / ppt / xls
-- / xlsx added), not 006's original 7. Re-asserting 006's narrower
-- array here would silently undo 008 on every project this runs
-- against — which, being migration 011, is all of them. public and
-- file_size_limit are unchanged from both prior migrations.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'resources',
  'resources',
  TRUE,
  26214400,
  ARRAY[
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/zip',
    'application/x-zip-compressed',
    'image/jpeg',
    'image/png'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public              = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;


-- ─── 4. Row Level Security — storage.objects ──────────────────────
-- Byte-for-byte the same 5 policies as 006_storage_architecture.sql's
-- Section 3 (see that file for the full policy-matrix table and
-- reasoning) — repeated here, not imported, since SQL has no
-- cross-file include mechanism and a DROP POLICY IF EXISTS + CREATE
-- POLICY pair is itself already idempotent, so simply re-running the
-- same 5 statements is the correct, minimal fix. Nothing about the
-- policy matrix changed from what 006 already documented.

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "resources_bucket_select_all" ON storage.objects;
CREATE POLICY "resources_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'resources');

DROP POLICY IF EXISTS "resources_bucket_insert_admin" ON storage.objects;
CREATE POLICY "resources_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'resources' AND is_admin());

DROP POLICY IF EXISTS "resources_bucket_update_admin" ON storage.objects;
CREATE POLICY "resources_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'resources' AND is_admin())
  WITH CHECK (bucket_id = 'resources' AND is_admin());

DROP POLICY IF EXISTS "resources_bucket_delete_admin" ON storage.objects;
CREATE POLICY "resources_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'resources' AND is_admin());

DROP POLICY IF EXISTS "storage_full_access_super_admin" ON storage.objects;
CREATE POLICY "storage_full_access_super_admin"
  ON storage.objects FOR ALL
  USING (is_super_admin())
  WITH CHECK (is_super_admin());


-- ─── 5. Verify (informational — safe to run) ──────────────────────
--
-- SELECT id, allowed_mime_types FROM storage.buckets WHERE id = 'resources';
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'storage' AND tablename = 'objects'
-- ORDER  BY policyname;
-- -- Expect exactly 5 rows: resources_bucket_select_all,
-- -- resources_bucket_insert_admin, resources_bucket_update_admin,
-- -- resources_bucket_delete_admin, storage_full_access_super_admin.


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
-- Identical to 006_storage_architecture.sql's own rollback section —
-- this migration doesn't add anything 006 didn't already intend to
-- own, so reverting it means reverting back to 006's original scope.
--
-- DROP POLICY IF EXISTS "storage_full_access_super_admin"   ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_delete_admin"     ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_update_admin"     ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_insert_admin"     ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_select_all"       ON storage.objects;
-- DROP FUNCTION IF EXISTS is_super_admin();
-- -- is_admin() is NOT dropped here — 003/005/007/010 all depend on it
-- -- independently of this migration; dropping it would break RLS this
-- -- migration never owned. The bucket row is left alone for the same
-- -- reason 006's own rollback warns about: 008 also depends on it
-- -- existing, and deleting a non-empty bucket via SQL leaves orphaned
-- -- files with no bucket reference.
--
-- =============================================================
-- End of migration 011_storage_rls_repair.sql
-- =============================================================

-- =============================================================
-- Migration: 006_storage_architecture.sql
-- ChE Vault — Storage Architecture for Academic Resources
-- =============================================================
-- Milestone 3.4B. Companion to 005_resource_architecture.sql
-- (which created the `resources` *table*) — this migration creates
-- the Supabase Storage *bucket* that table's storage_path column
-- points into, plus the Row Level Security policies that govern who
-- may read/write objects inside it.
--
-- This migration does NOT touch academic_years / semesters /
-- subjects / categories / resources (no ALTER/DROP on any of them —
-- DML-free, schema-free for every app table). It only:
--   1. Creates/configures one row in storage.buckets.
--   2. Creates ONE new helper function: is_super_admin().
--   3. Creates Row Level Security policies on storage.objects.
--
-- is_admin() is assumed to already exist (created in
-- 003_academic_structure.sql) and is reused, not redefined — the
-- Roles & Permissions milestone is intentionally left untouched.
--
-- Run order: execute this file once against your Supabase project
-- via the SQL editor (Dashboard → SQL Editor → New query), after
-- 003_academic_structure.sql, 004_subjects_refinement.sql, and
-- 005_resource_architecture.sql have already been applied.
-- Safe to re-run: every statement below is idempotent.
-- =============================================================


-- ─── 1. The "resources" bucket ───────────────────────────────────
-- One dedicated bucket for every academic resource file (PDF / DOCX /
-- PPTX / ZIP / JPG / JPEG / PNG). The id/name 'resources' matches
-- STORAGE_BUCKETS.RESOURCES in config/supabase.config.js and the
-- storage_path comment on the `resources` table in migration 005
-- ("path inside the Supabase 'resources' bucket") — there is exactly
-- one bucket name used across the SQL, the JS config, and the docs.
--
-- public = TRUE: matches the existing public-read pattern already
-- used by every table's SELECT policy in this project (anon SELECT
-- on academic_years / semesters / subjects / categories / resources
-- is all `USING (TRUE)`). A public bucket lets a resource's file be
-- fetched via its public CDN URL exactly as freely as its `resources`
-- row can already be read by anyone — files and metadata stay
-- consistently open. See the commented-out PRIVATE BUCKET VARIANT at
-- the bottom of this file if you would rather gate file bytes behind
-- a signed URL (storage.service.js#getSignedUrl already supports this
-- with zero code changes — only this bucket's `public` flag and the
-- SELECT policy in Section 3 would need to change).
--
-- file_size_limit matches resources.file_size's CHECK constraint
-- (26214400 bytes = 25 MB) from migration 005, and
-- config/storage.config.js#MAX_RESOURCE_FILE_BYTES.
--
-- allowed_mime_types is a second, storage-engine-level guard behind
-- the app-level extension allow-list in services/core/fileValidation.js
-- (config/storage.config.js#ALLOWED_RESOURCE_EXTENSIONS) — defense in
-- depth, not a replacement for it.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'resources',
  'resources',
  TRUE,
  26214400,
  ARRAY[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'image/jpeg',
    'image/png',
    'application/zip',
    'application/x-zip-compressed'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public             = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;


-- ─── 2. is_super_admin() helper ──────────────────────────────────
-- Mirrors the existing is_admin() pattern from 003_academic_structure.sql
-- (same STABLE SQL function style, same auth.jwt() app_metadata read)
-- but checks for the exact 'super_admin' role rather than "admin or
-- above". is_admin() itself is NOT redefined here — only referenced —
-- so the Roles & Permissions milestone stays untouched.
--
--   CREATE OR REPLACE FUNCTION is_admin()
--   RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
--     SELECT (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin')
--   $$;
--
-- Prerequisite: the function above must already exist in your project
-- (it does, as of migration 003). If it does not, create it first —
-- every policy below that calls is_admin() will otherwise fail.

CREATE OR REPLACE FUNCTION is_super_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') = 'super_admin'
$$;

COMMENT ON FUNCTION is_super_admin() IS
  'TRUE only for the super_admin role. Used by Storage RLS policies to '
  'grant unrestricted (full-access) object permissions, distinct from '
  'is_admin() which is "admin or above" and is scoped to the resources '
  'bucket only for storage purposes (see Section 3).';


-- ─── 3. Row Level Security — storage.objects ─────────────────────
-- RLS is enabled on storage.objects by default in every Supabase
-- project; the ALTER below is a no-op safety net, consistent with how
-- every other migration in this project explicitly enables RLS on the
-- tables it creates.
--
-- Policy matrix (per the Milestone 3.4B spec):
--
--   Role         | SELECT (read) | INSERT (upload) | UPDATE (replace) | DELETE
--   ------------ | -------------- | ---------------- | ------------------ | ------
--   Student      | ✅ (public)    | ❌               | ❌                 | ❌
--   Admin        | ✅ (public)    | ✅ (resources bucket only) | ✅ (resources bucket only) | ✅ (resources bucket only)
--   Super Admin   | ✅ (everywhere)| ✅ (everywhere)  | ✅ (everywhere)    | ✅ (everywhere)
--
-- "Replace" in Supabase Storage is performed by re-running upload()
-- with upsert=true against an existing path; Supabase's storage API
-- evaluates that against the UPDATE policy (storage.objects already
-- has the row), so granting UPDATE is what makes replaceResourceFile()
-- in services/storage.service.js work for admins.
--
-- Admin's INSERT/UPDATE/DELETE policies are scoped to bucket_id =
-- 'resources' only — an Admin's elevated storage privilege is
-- specifically about managing *academic resources*, not every bucket
-- this project might ever have (e.g. the separate 'images' bucket from
-- the Authentication milestone). Super Admin's policy has no bucket
-- condition at all, which is the concrete meaning of "full access"
-- here: Super Admin can manage any bucket, Admin can only manage this
-- one. Postgres OR's multiple permissive policies together for the
-- same command, so super_admin (who also satisfies is_admin()) is
-- still covered by the admin policies too — the super_admin policy
-- only adds reach, it never subtracts from what admin already grants.

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

-- Everyone (including anonymous visitors and signed-in Students) may
-- read any object in the resources bucket — matches the public-read
-- pattern already used by the `resources` table itself.
DROP POLICY IF EXISTS "resources_bucket_select_all" ON storage.objects;
CREATE POLICY "resources_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'resources');

-- Admin / Super Admin may upload new objects into the resources bucket.
DROP POLICY IF EXISTS "resources_bucket_insert_admin" ON storage.objects;
CREATE POLICY "resources_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'resources' AND is_admin());

-- Admin / Super Admin may replace (upsert-overwrite) objects in the
-- resources bucket.
DROP POLICY IF EXISTS "resources_bucket_update_admin" ON storage.objects;
CREATE POLICY "resources_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'resources' AND is_admin())
  WITH CHECK (bucket_id = 'resources' AND is_admin());

-- Admin / Super Admin may delete objects from the resources bucket.
DROP POLICY IF EXISTS "resources_bucket_delete_admin" ON storage.objects;
CREATE POLICY "resources_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'resources' AND is_admin());

-- Super Admin: full, unrestricted access to every operation on every
-- bucket (not just 'resources'). This is the literal "Super Admin —
-- Full access" requirement; admins above are intentionally narrower.
DROP POLICY IF EXISTS "storage_full_access_super_admin" ON storage.objects;
CREATE POLICY "storage_full_access_super_admin"
  ON storage.objects FOR ALL
  USING (is_super_admin())
  WITH CHECK (is_super_admin());


-- ─── 4. Verify (informational — safe to run) ──────────────────────
-- Uncomment to confirm the bucket and policies landed correctly:
--
-- SELECT id, name, public, file_size_limit, allowed_mime_types
-- FROM   storage.buckets
-- WHERE  id = 'resources';
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'storage' AND tablename = 'objects'
-- ORDER  BY policyname;


-- ─── PRIVATE BUCKET VARIANT (reference only — do NOT run by default) ─
-- If a future requirement needs resource files to be fully private
-- (no public CDN URL at all, signed URLs only), swap to this variant
-- instead of Sections 1 and the SELECT policy above. No JS changes are
-- needed elsewhere — services/storage.service.js#getSignedUrl already
-- implements the read path this variant requires.
--
-- UPDATE storage.buckets SET public = FALSE WHERE id = 'resources';
--
-- DROP POLICY IF EXISTS "resources_bucket_select_all" ON storage.objects;
-- CREATE POLICY "resources_bucket_select_authenticated"
--   ON storage.objects FOR SELECT
--   USING (bucket_id = 'resources' AND auth.role() = 'authenticated');


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP POLICY IF EXISTS "storage_full_access_super_admin"   ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_delete_admin"     ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_update_admin"     ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_insert_admin"     ON storage.objects;
-- DROP POLICY IF EXISTS "resources_bucket_select_all"       ON storage.objects;
-- DROP FUNCTION IF EXISTS is_super_admin();
-- DELETE FROM storage.buckets WHERE id = 'resources';
--   -- ⚠ Only delete the bucket row if it is also empty of objects —
--   -- Supabase refuses to delete a non-empty bucket via the dashboard,
--   -- and deleting via SQL while objects remain leaves orphaned files
--   -- with no bucket reference. Remove all objects first if reverting.
--
-- =============================================================
-- End of migration 006_storage_architecture.sql
-- =============================================================

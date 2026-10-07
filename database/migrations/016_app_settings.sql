-- =============================================================
-- Migration: 016_app_settings.sql
-- ChE Vault — Admin Settings: Database + Storage Foundation
-- =============================================================
-- Finishes the Admin Settings page (pages/admin/AdminSettingsPage.js),
-- which has been Phase 1 UI only up to this point: General fields
-- read config/app.config.js#APP_CONFIG directly and Save is a no-op
-- toast. This migration adds the persistence layer underneath it —
-- see services/settings.service.js for the companion JS.
--
-- Scope, per the Settings spec (§3.1): only the fields the existing
-- Settings UI already exposes as editable become persistent —
-- Application Name / Department Name / Institution Name (General) and
-- Department Logo / Department Banner (Branding). The "Information"
-- section (Supabase URL, storage bucket names, environment) stays
-- read-only, sourced from config exactly as today — it was never a
-- database concept and the spec says not to make read-only fields
-- editable just because we can.
--
-- This migration does NOT touch academic_years / semesters /
-- subjects / categories / resources / any existing table, and does
-- NOT redefine is_admin() or is_super_admin() — both already exist
-- (003, 006) and are reused as-is, matching every migration since.
-- It only:
--   1. Creates ONE new table: app_settings (a single-row/singleton
--      config record — see §1 for why, not a generic settings engine).
--   2. Creates ONE new Storage bucket: 'branding'.
--   3. Creates Row Level Security policies on both.
--
-- Run order: after 015_department_gallery.sql. Safe to re-run — every
-- statement below is idempotent.
-- =============================================================


-- ─── 1. app_settings ──────────────────────────────────────────────
-- Prefer a single settings/configuration record (Settings spec §4)
-- over a generic key/value settings table: there are exactly 5
-- editable fields today, all unrelated in type (3 short strings, 2
-- image references), and a generic EAV-style table would need to
-- reinvent typing/validation for no real benefit at this size. A
-- plain row with named columns is the smallest thing that works and
-- is trivial to extend later if that ever changes.
--
-- Singleton enforcement: `id SMALLINT PRIMARY KEY DEFAULT 1` plus
-- `CHECK (id = 1)` means a second INSERT can only ever collide on the
-- primary key — there is no application code path, RLS bug, or manual
-- SQL Editor mistake that can leave this table with more than one
-- row. This is the same idea as a UUID primary key everywhere else in
-- this schema, just deliberately NOT a UUID: every row that will ever
-- exist here has one well-known identity, so a real generated UUID
-- would only make `getSettings()` harder to write (SELECT ... LIMIT 1
-- vs. SELECT ... WHERE id = 1) for no benefit.
--
-- app_name / department_name / institution_name default to today's
-- config/app.config.js#APP_CONFIG values, so the seed insert below
-- (and any environment that re-applies this migration fresh) starts
-- database state and hard-coded config in agreement. Settings spec
-- §9 (Defaults / Backward Compatibility) additionally handles the
-- case where this row doesn't exist yet at all — services/settings.
-- service.js#getSettings() falls back to the same APP_CONFIG values
-- at the JS layer, so the app degrades safely if this migration
-- hasn't been applied yet in a given environment, not only after.
--
-- logo_path / banner_path store the object's path inside the new
-- 'branding' bucket below (Section 2) — the same "table stores the
-- path, the service resolves the public URL on read" split already
-- used by resources.storage_path (005) and gallery_media.url (015).
-- Both are nullable: NULL is the real, first-class "no custom
-- logo/banner set yet, show the default placeholder" state, not an
-- edge case to special-case around.

CREATE TABLE IF NOT EXISTS app_settings (
  id                SMALLINT NOT NULL DEFAULT 1,
  app_name          TEXT NOT NULL DEFAULT 'ChE Vault',
  department_name   TEXT NOT NULL DEFAULT 'Chemical Engineering',
  institution_name  TEXT NOT NULL DEFAULT 'RUET',
  logo_path         TEXT,
  banner_path       TEXT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT app_settings_pkey PRIMARY KEY (id),
  CONSTRAINT app_settings_singleton CHECK (id = 1),
  CONSTRAINT app_settings_app_name_not_blank CHECK (btrim(app_name) <> ''),
  CONSTRAINT app_settings_department_name_not_blank CHECK (btrim(department_name) <> ''),
  CONSTRAINT app_settings_institution_name_not_blank CHECK (btrim(institution_name) <> '')
);

COMMENT ON TABLE app_settings IS
  'Single-row (id always = 1) application configuration record for '
  'the Admin Settings page. Editable fields only — Supabase URL and '
  'other environment/informational values shown on that page stay '
  'sourced from config/supabase.config.js, never stored here (Settings '
  'spec §3.1, §4: do not move environment secrets into the database).';

COMMENT ON COLUMN app_settings.id IS
  'Always 1 — see this migration''s header for the singleton-row design.';
COMMENT ON COLUMN app_settings.app_name IS
  'Displayed application name. Defaults to config/app.config.js#APP_CONFIG.appName.';
COMMENT ON COLUMN app_settings.department_name IS
  'Displayed department name. Defaults to config/app.config.js#APP_CONFIG.department.';
COMMENT ON COLUMN app_settings.institution_name IS
  'Displayed institution name. Defaults to config/app.config.js#APP_CONFIG.institution.';
COMMENT ON COLUMN app_settings.logo_path IS
  'Path of the department logo inside the Supabase ''branding'' storage '
  'bucket (Section 2 below), or NULL if no logo has been uploaded.';
COMMENT ON COLUMN app_settings.banner_path IS
  'Path of the department banner inside the Supabase ''branding'' storage '
  'bucket (Section 2 below), or NULL if no banner has been uploaded.';

-- Seed the one row this table will ever hold. ON CONFLICT DO NOTHING
-- means re-running this migration never overwrites an admin's saved
-- changes with these defaults again.
INSERT INTO app_settings (id, app_name, department_name, institution_name)
VALUES (1, 'ChE Vault', 'Chemical Engineering', 'RUET')
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON app_settings;
CREATE TRIGGER trg_app_settings_updated_at
  BEFORE UPDATE ON app_settings
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ─── 2. The "branding" Storage bucket ─────────────────────────────
-- A dedicated bucket for Department Logo / Banner uploads, separate
-- from 'resources' (academic files) and 'gallery' (memories media) —
-- and deliberately NOT the 'images' bucket referenced in
-- config/supabase.config.js and services/storage.service.js, which —
-- per database/README.md's Department Gallery section and this same
-- check repeated here — no migration has ever actually provisioned a
-- storage.buckets row or RLS policy for. 015 already established that
-- reusing that gap is the wrong precedent to follow; 'branding'
-- follows the same actually-complete 'resources'/'gallery' bucket
-- architecture (006/011/015) instead, so it starts out fully working.
--
-- Public = TRUE: matches app_settings' own public-read policy below
-- (Section 3) and every other public bucket in this project — a
-- department's logo/banner is meant to be visible to every visitor,
-- including anonymous ones on a public-facing page.
--
-- Size limit: 5 MB, deliberately smaller than resources' 25 MB or
-- gallery's 100 MB. A logo or banner is a small, typically-optimized
-- site-chrome image, not a document or event photo/video — this is
-- this migration's own considered default (there is no existing
-- column or config value it's derived from), tunable later without
-- touching application code.
--
-- Allowed MIME types: the same 3 static raster types already used
-- for images throughout this project (config/supabase.config.js#
-- ALLOWED_MIME_TYPES.image is jpeg/png/webp/gif) minus animated GIF,
-- which doesn't fit department branding use and is otherwise unused
-- on this bucket.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'branding',
  'branding',
  TRUE,
  5242880,
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE SET
  public              = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;


-- ─── 3. Row Level Security ────────────────────────────────────────
-- Same shape as every other table/bucket in this project (Settings
-- spec §10): public read, Admin/Super Admin write, is_admin() /
-- is_super_admin() reused exactly as 003/006 left them — no new
-- permission system. Public SELECT is required, not merely allowed:
-- Settings spec §8 asks the application itself to consume these
-- values (app name, branding) in its own UI, including pages an
-- anonymous or student visitor can see, so those reads must not
-- require authentication any more than the resources/categories they
-- sit alongside already do.

ALTER TABLE app_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "app_settings_select_public" ON app_settings;
CREATE POLICY "app_settings_select_public"
  ON app_settings FOR SELECT
  USING (TRUE);

DROP POLICY IF EXISTS "app_settings_insert_admin" ON app_settings;
CREATE POLICY "app_settings_insert_admin"
  ON app_settings FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "app_settings_update_admin" ON app_settings;
CREATE POLICY "app_settings_update_admin"
  ON app_settings FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "app_settings_delete_admin" ON app_settings;
CREATE POLICY "app_settings_delete_admin"
  ON app_settings FOR DELETE
  USING (is_admin());

-- INSERT is granted (not just UPDATE) so services/settings.service.js
-- can safely upsert — defense in depth matching Settings spec §9: if
-- this table's seed row is ever missing in some environment (this
-- migration not yet applied, or the row manually removed), the first
-- admin to hit Save still succeeds instead of silently failing on a
-- 0-row UPDATE. In normal operation the seed insert above means this
-- path is never exercised.


-- RLS on storage.objects is already enabled (006). Bucket-scoped
-- policies below follow the exact resources_bucket_*/gallery_bucket_*
-- pattern (006/015) — no new Super Admin policy is added because
-- 006's bucket-agnostic "storage_full_access_super_admin" (no
-- bucket_id condition) already covers 'branding' the moment its
-- bucket row exists, same as it did for 'gallery' in 015.

DROP POLICY IF EXISTS "branding_bucket_select_all" ON storage.objects;
CREATE POLICY "branding_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'branding');

DROP POLICY IF EXISTS "branding_bucket_insert_admin" ON storage.objects;
CREATE POLICY "branding_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'branding' AND is_admin());

DROP POLICY IF EXISTS "branding_bucket_update_admin" ON storage.objects;
CREATE POLICY "branding_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'branding' AND is_admin())
  WITH CHECK (bucket_id = 'branding' AND is_admin());

DROP POLICY IF EXISTS "branding_bucket_delete_admin" ON storage.objects;
CREATE POLICY "branding_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'branding' AND is_admin());


-- ─── 4. Verify (informational — safe to run) ──────────────────────
-- Uncomment to confirm everything landed correctly:
--
-- SELECT * FROM app_settings;
--
-- SELECT id, public, file_size_limit, allowed_mime_types
-- FROM   storage.buckets WHERE id = 'branding';
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  (schemaname = 'public' AND tablename = 'app_settings')
--    OR  (schemaname = 'storage' AND tablename = 'objects' AND policyname LIKE 'branding_%')
-- ORDER  BY policyname;


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP POLICY IF EXISTS "branding_bucket_delete_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "branding_bucket_update_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "branding_bucket_insert_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "branding_bucket_select_all"   ON storage.objects;
-- DELETE FROM storage.buckets WHERE id = 'branding';
--   -- ⚠ Only if also empty of objects, same caveat as 006/015.
-- DROP POLICY IF EXISTS "app_settings_delete_admin" ON app_settings;
-- DROP POLICY IF EXISTS "app_settings_update_admin" ON app_settings;
-- DROP POLICY IF EXISTS "app_settings_insert_admin" ON app_settings;
-- DROP POLICY IF EXISTS "app_settings_select_public" ON app_settings;
-- DROP TRIGGER IF EXISTS trg_app_settings_updated_at ON app_settings;
-- DROP TABLE IF EXISTS app_settings;

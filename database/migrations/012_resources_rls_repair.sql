-- =============================================================
-- Migration: 012_resources_rls_repair.sql
-- ChE Vault — Release Candidate Debugging Pass (post-3.3.9)
-- =============================================================
-- Root cause (confirmed by replaying this project's migration
-- history against a local Postgres instance seeded with a
-- stand-in auth/storage schema, then instrumenting each statement
-- — not by re-reading the SQL and assuming): the same class of bug
-- 011_storage_rls_repair.sql fixed for storage.objects also hit
-- 005_resource_architecture.sql's own policies on "resources", and
-- nothing has re-asserted them since.
--
-- 005_resource_architecture.sql's resources_insert_admin,
-- resources_update_admin, and resources_delete_admin all call
-- is_admin() in USING / WITH CHECK, resolved at CREATE POLICY time.
-- If 005 was ever run against a live project before 003's
-- retroactive is_admin() fix landed (see 011's header for that
-- history), those 3 CREATE POLICY statements failed at creation —
-- while CREATE TABLE resources/categories, the seed data, and
-- resources_select_public / categories_select_public all succeeded,
-- since none of those reference is_admin(). That split is exactly
-- reproducible locally: SELECT-based reads (browsing, dashboard,
-- search) keep working, while any INSERT into resources is rejected
-- by RLS with no permissive policy to allow it — the "new row
-- violates row-level security policy" / "403" pair reported during
-- Release Candidate testing.
--
-- 011 re-asserted storage.objects (5 policies) but was scoped to
-- storage only, per its own title — it never touched "resources",
-- so this gap survived that repair pass. This migration is the
-- equivalent re-assertion for "resources", following the identical
-- pattern:
--   1. Re-creates is_admin() (CREATE OR REPLACE — a no-op if it
--      already exists correctly, the actual fix if it's still
--      missing on this project).
--   2. Re-creates all 4 Row Level Security policies on "resources"
--      (DROP POLICY IF EXISTS + CREATE POLICY).
--   3. Re-asserts "categories_select_public" for completeness —
--      categories has no write policies by design (see 005's own
--      comment: "read-only for everyone, no write policies
--      whatsoever"), so there is nothing else to repair there.
--
-- This migration does not change any table schema, does not touch
-- storage.objects / academic_years / semesters / subjects, and does
-- not edit 003 or 005 in place. Safe to re-run any number of times,
-- and safe to run even if "resources" policies already exist
-- correctly (DROP POLICY IF EXISTS makes each pair idempotent).
--
-- Run order: after 003_academic_structure.sql and
-- 005_resource_architecture.sql — though, like 011, this file does
-- not actually depend on either having fully succeeded; it's written
-- to be correct from an empty "no resources write policies yet"
-- state, or as a plain no-op re-run on a project where 005 already
-- fully succeeded.
-- =============================================================


-- ─── 1. is_admin() ────────────────────────────────────────────────
-- Identical to the function materialized in
-- 003_academic_structure.sql and re-declared in
-- 011_storage_rls_repair.sql. Re-declared again here for the same
-- self-containment reason — see this file's header for why a
-- project's live copy of 003 might predate that fix.

CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin')
$$;

COMMENT ON FUNCTION is_admin() IS
  'TRUE for the admin and super_admin roles. Reused (not redefined) by '
  'every later migration''s RLS policies — see 005, 006, 010, and '
  '007_profiles_and_role_sync.sql.';


-- ─── 2. Row Level Security — categories, resources ────────────────
-- Byte-for-byte the same 4 policies as 005_resource_architecture.sql's
-- Section 5 (see that file for the full policy-matrix reasoning) —
-- repeated here, not imported, since SQL has no cross-file include
-- mechanism and a DROP POLICY IF EXISTS + CREATE POLICY pair is
-- itself already idempotent, so simply re-running the same
-- statements is the correct, minimal fix. Nothing about the policy
-- matrix changed from what 005 already documented.

ALTER TABLE categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE resources  ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "categories_select_public" ON categories;
CREATE POLICY "categories_select_public"
  ON categories FOR SELECT USING (TRUE);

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


-- ─── 3. Verify (informational — safe to run) ──────────────────────
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'public' AND tablename = 'resources'
-- ORDER  BY policyname;
-- -- Expect exactly 4 rows: resources_delete_admin, resources_insert_admin,
-- -- resources_select_public, resources_update_admin.
--
-- SELECT policyname FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'categories';
-- -- Expect exactly 1 row: categories_select_public.
--
-- -- To check WHICH of these were actually missing before this ran on
-- -- this project, run the same query prior to applying this file.


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
-- Identical to 005_resource_architecture.sql's own rollback scope —
-- this migration doesn't add anything 005 didn't already intend to
-- own, so reverting it means reverting to 005's original scope.
--
-- DROP POLICY IF EXISTS "resources_delete_admin"     ON resources;
-- DROP POLICY IF EXISTS "resources_update_admin"     ON resources;
-- DROP POLICY IF EXISTS "resources_insert_admin"     ON resources;
-- DROP POLICY IF EXISTS "resources_select_public"    ON resources;
-- DROP POLICY IF EXISTS "categories_select_public"   ON categories;
-- -- is_admin() is NOT dropped here — 003/006/007/010/011 all depend
-- -- on it independently of this migration; dropping it would break
-- -- RLS this migration never owned.
--
-- =============================================================
-- End of migration 012_resources_rls_repair.sql
-- =============================================================

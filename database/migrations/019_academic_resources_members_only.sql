-- =============================================================
-- Migration: 019_academic_resources_members_only.sql
-- ChE Vault — FINAL SECURITY FIX: Academic Resources Members-Only
-- =============================================================
-- Pre-launch security correction. Manual testing found that
-- anonymous visitors — and signed-in users who have never claimed a
-- student directory entry — could read every row of `resources` and
-- fetch every file in the `resources` Storage bucket, because
-- 012_resources_rls_repair.sql's `resources_select_public` and
-- 011_storage_rls_repair.sql's `resources_bucket_select_all` both
-- grant SELECT with no role check at all (`USING (TRUE)` /
-- `bucket_id = 'resources'`). This migration is additive only — it
-- does not edit 005/006/011/012 in place — and narrows exactly those
-- two policies, plus the bucket's own `public` flag, to the intended
-- rule:
--
--   Anonymous                              -> no access
--   Authenticated, no claimed student row  -> no access
--   Authenticated, claimed student row     -> access
--   Admin / Super Admin                    -> access (unchanged)
--
-- "Claimed student row" reuses this project's existing source of
-- truth — students.claimed_profile_id, the column
-- 013_batch_and_student_directory.sql created and
-- 014_student_profile_claiming.sql's claim_student_profile() RPC
-- writes to — via a new is_claimed_student() helper (Section 1)
-- rather than a second, parallel definition of "claimed."
--
-- Nothing here touches categories, subjects, semesters,
-- academic_years, students, batches, profiles, or any other bucket
-- (gallery/branding/student-avatars/teacher-photos) — every one of
-- those keeps exactly the RLS it already had. Categories in
-- particular stay on categories_select_public: the six category
-- names (Books, Class Notes, ...) are fixed labels, not academic
-- content, and public-facing pieces of this app (the homepage's
-- category pills, every page's own nav) already assume they're
-- always readable.
--
-- Section 4 (get_public_resource_counts()) is a direct, necessary
-- consequence of Sections 2-3, not a separate feature: the public
-- homepage (index.html) computes its "Resources" stat and its
-- per-semester counts by fetching real `resources` rows and taking
-- .length / grouping them client-side — which, after Sections 2-3, an
-- anonymous visitor can no longer do, so those two numbers would
-- silently read zero for most homepage visitors instead of the true
-- counts. Section 4 gives the homepage a public, aggregate-only,
-- row-data-free way to keep showing an accurate total/per-semester
-- count — the same SECURITY-DEFINER-aggregate shape
-- 010_vault_stats_rpc.sql already established for the Admin
-- Dashboard's stat cards (that function stays admin-only and is not
-- touched here — this is a second, narrower, deliberately-public
-- function, not a widening of that one).
--
-- Run order: after every migration through 018. Safe to re-run —
-- every statement below is idempotent (DROP POLICY IF EXISTS + CREATE
-- POLICY, CREATE OR REPLACE FUNCTION, UPDATE ... SET the same value).
-- =============================================================


-- ─── 1. is_claimed_student() ──────────────────────────────────────
-- TRUE iff the caller is signed in AND owns a claimed row in
-- `students` (students.claimed_profile_id = auth.uid()) — the exact
-- relationship 014_student_profile_claiming.sql's
-- claim_student_profile() RPC writes, surfaced here as a reusable
-- boolean the same way is_admin()/is_super_admin() already are.
--
-- SECURITY DEFINER (+ search_path pinned to public, same
-- search-path-hijacking precedent 007/010/014 already document): not
-- strictly required today, since students_select_public (013) is
-- already `USING (TRUE)` — an invoker-rights version of this function
-- would return the identical answer right now. It's SECURITY DEFINER
-- anyway, matching this project's own established pattern for "a
-- reusable authorization check that queries a table on the caller's
-- behalf" (claim_student_profile() (014), get_vault_stats() (010)),
-- so this function's correctness never depends on students' own
-- SELECT policy staying exactly as permissive as it is today.
--
-- STABLE, not VOLATILE: a plain equality lookup with no side effects,
-- same as is_admin()/is_super_admin() — an index
-- (idx_students_claimed_profile_id_unique, 013) already backs the
-- claimed_profile_id lookup, so this is a single indexed row check,
-- not a table scan, however many times a query calls it.
--
-- No explicit GRANT EXECUTE, matching get_vault_stats() (010) /
-- claim_student_profile() (014) — Postgres grants EXECUTE on new
-- functions to PUBLIC by default, and this project has not revoked
-- that default anywhere.

CREATE OR REPLACE FUNCTION is_claimed_student()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM students WHERE claimed_profile_id = auth.uid()
  )
$$;

COMMENT ON FUNCTION is_claimed_student() IS
  'TRUE iff the caller is signed in and owns a claimed students row '
  '(students.claimed_profile_id = auth.uid()) -- the relationship '
  'claim_student_profile() (014_student_profile_claiming.sql) writes. '
  'Used by the resources/Storage SELECT policies below, the same way '
  'is_admin() is used everywhere else in this project.';


-- ─── 2. Row Level Security — resources (academic resource rows) ──
-- Narrows resources_select_public (005/012 — USING (TRUE), i.e. every
-- anonymous and authenticated caller alike) to Admin/Super Admin OR a
-- claimed student. Every other resources policy
-- (resources_insert_admin / resources_update_admin /
-- resources_delete_admin, all is_admin()-gated already) and every
-- categories policy is untouched.
--
-- resources_with_context (005's Section 7) was already created
-- WITH (security_invoker = on) specifically so a view can never
-- silently widen a caller's access back out past whatever this
-- policy says — see that view's own comment. So every current reader
-- of it (resource.service.js#getResources() /
-- search.service.js#searchResources()) is covered by this one change,
-- with no separate view fix needed.

ALTER TABLE resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "resources_select_public" ON resources;
DROP POLICY IF EXISTS "resources_select_members" ON resources;
CREATE POLICY "resources_select_members"
  ON resources FOR SELECT
  USING (
    is_admin()
    OR is_claimed_student()
  );


-- ─── 3. Storage — the "resources" bucket becomes private ─────────
-- Two changes, both required together (neither alone is sufficient):
--
--   (a) storage.buckets.public: TRUE -> FALSE. A public bucket
--       bypasses storage.objects' own RLS entirely for retrieval —
--       Supabase's own docs describe a public bucket as bypassing
--       access control for retrieving/serving files, so anyone who
--       has (or guesses/discovers) an asset URL can fetch it
--       regardless of what SELECT policy says. Leaving `public =
--       TRUE` would make (b) below purely decorative.
--   (b) resources_bucket_select_all (006/011 — USING (bucket_id =
--       'resources'), no role check) -> resources_bucket_select_members,
--       the same Admin-or-claimed-student rule as Section 2, scoped
--       to this one bucket exactly like the policy it replaces.
--
-- This is the exact "PRIVATE BUCKET VARIANT" 006_storage_architecture.sql
-- already sketched (in a comment, never applied) for this future
-- need — reused here, tightened from that sketch's plain "any
-- authenticated caller" to this project's real rule (claimed student,
-- not merely signed in). services/storage.service.js#getSignedUrl()
-- already exists (that same comment names it) and needs no DB-side
-- changes itself — createSignedUrl() is subject to this SELECT
-- policy the same as any other read, which is exactly what makes it
-- safe to hand out from here on.
--
-- Write/delete policies (resources_bucket_insert_admin /
-- _update_admin / _delete_admin, and Super Admin's bucket-agnostic
-- storage_full_access_super_admin) are untouched — they were already
-- is_admin()/is_super_admin()-gated, and this migration only changes
-- who may READ.

ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;

UPDATE storage.buckets SET public = FALSE WHERE id = 'resources';

DROP POLICY IF EXISTS "resources_bucket_select_all" ON storage.objects;
DROP POLICY IF EXISTS "resources_bucket_select_members" ON storage.objects;
CREATE POLICY "resources_bucket_select_members"
  ON storage.objects FOR SELECT
  USING (
    bucket_id = 'resources'
    AND (is_admin() OR is_claimed_student())
  );


-- ─── 4. get_public_resource_counts() — public homepage aggregate ──
-- SECURITY DEFINER + no is_admin() gate (deliberately, unlike
-- get_vault_stats() (010), which stays admin-only and is not modified
-- by this migration): this function is meant to be called by
-- anonymous visitors. Returns COUNTS ONLY — never a resource id,
-- title, storage_path, or any other row-level column — so it cannot
-- become a second way to read the data Sections 2-3 above just
-- restricted. Mirrors get_vault_stats()'s json_build_object /
-- SECURITY DEFINER / STABLE shape and its "ORDER BY inside the
-- subquery, plain json_agg(row_to_json(t)) outside it" pattern for a
-- deterministically-ordered array; LANGUAGE sql (not plpgsql) since,
-- unlike that function, this one has no branching/RAISE to justify
-- plpgsql — same reasoning is_admin()/is_claimed_student() above stay
-- LANGUAGE sql.
--
-- by_semester carries semester_number (1-8, matching the Vault's own
-- ?semester= query param and index.html's hand-written 8-card
-- semester grid) rather than semester_id, so the homepage's static
-- semester array can key off the same small integer it already uses
-- for its own href, with no id-to-slot lookup needed on that side.

CREATE OR REPLACE FUNCTION get_public_resource_counts()
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'total_resources', (
      SELECT count(*) FROM resources WHERE is_active = TRUE AND is_archive = FALSE
    ),
    'by_semester', (
      SELECT coalesce(json_agg(row_to_json(t)), '[]'::json)
      FROM (
        SELECT
          sem.semester_number,
          sem.label AS semester_label,
          count(r.id) FILTER (
            WHERE r.is_active = TRUE AND r.is_archive = FALSE
          ) AS resource_count
        FROM semesters sem
        LEFT JOIN subjects  s ON s.semester_id = sem.id
        LEFT JOIN resources r ON r.subject_id  = s.id
        GROUP BY sem.id, sem.semester_number, sem.label
        ORDER BY sem.semester_number
      ) t
    )
  )
$$;

COMMENT ON FUNCTION get_public_resource_counts() IS
  'Public, aggregate-only resource counts (total + per-semester) for '
  'the homepage "Vault by Numbers" stat and semester grid. SECURITY '
  'DEFINER and intentionally NOT is_admin()-gated -- callable by anon. '
  'Returns counts only, never resource rows/titles/paths. Called from '
  'services/stats.service.js#getPublicResourceCounts().';


-- ─── Verify (informational — safe to run) ─────────────────────────
--
-- SELECT policyname, cmd, qual FROM pg_policies
-- WHERE schemaname = 'public' AND tablename = 'resources'
-- ORDER BY policyname;
-- -- Expect exactly 4 rows: resources_delete_admin, resources_insert_admin,
-- -- resources_select_members, resources_update_admin.
--
-- SELECT policyname, cmd, qual FROM pg_policies
-- WHERE schemaname = 'storage' AND tablename = 'objects'
--   AND (policyname LIKE 'resources_bucket%' OR policyname = 'storage_full_access_super_admin')
-- ORDER BY policyname;
-- -- Expect exactly 5 rows: resources_bucket_delete_admin,
-- -- resources_bucket_insert_admin, resources_bucket_select_members,
-- -- resources_bucket_update_admin, storage_full_access_super_admin.
--
-- SELECT id, public FROM storage.buckets WHERE id = 'resources';
-- -- Expect public = false.
--
-- SELECT get_public_resource_counts();
-- -- Expect a JSON object with total_resources + by_semester — run this
-- -- as the anon role (no session) to confirm it needs none.
--
-- -- As an anonymous/unclaimed caller (see scripts/test/01_functional_tests.sql
-- -- for this project's local request.jwt.claims stubbing pattern):
-- -- SELECT is_claimed_student();   -- expect false
-- -- SELECT * FROM resources;       -- expect 0 rows
-- --
-- -- As a claimed student:
-- -- SELECT is_claimed_student();   -- expect true
-- -- SELECT * FROM resources;       -- expect the real, active rows


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP FUNCTION IF EXISTS get_public_resource_counts();
--
-- DROP POLICY IF EXISTS "resources_bucket_select_members" ON storage.objects;
-- CREATE POLICY "resources_bucket_select_all"
--   ON storage.objects FOR SELECT
--   USING (bucket_id = 'resources');
-- UPDATE storage.buckets SET public = TRUE WHERE id = 'resources';
--
-- DROP POLICY IF EXISTS "resources_select_members" ON resources;
-- CREATE POLICY "resources_select_public"
--   ON resources FOR SELECT USING (TRUE);
--
-- DROP FUNCTION IF EXISTS is_claimed_student();
--
-- =============================================================
-- End of migration 019_academic_resources_members_only.sql
-- =============================================================

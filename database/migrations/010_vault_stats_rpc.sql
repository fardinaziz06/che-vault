-- =============================================================
-- Migration: 010_vault_stats_rpc.sql
-- ChE Vault — Milestone 3.3.8: Vault Stats RPC
-- =============================================================
-- Ships the get_vault_stats() Postgres function that
-- services/stats.service.js#getVaultStats() has been calling via
-- client.rpc('get_vault_stats') since it was written — the function
-- was fully specified in that file's own header comment but never
-- actually shipped as a migration, and the sketch that *was* there
-- still counted a `courses` table that 003_academic_structure.sql
-- superseded with `subjects`. See
-- ChE-Vault-Milestone-3_3-Architecture-Plan.md §2.5.
--
-- Five keys match the five stat cards pages/admin-dashboard/
-- AdminDashboardPage.js already renders (total_resources, subjects,
-- semesters, users, archives) — no UI changes needed beyond wiring
-- that page to a real call instead of PLACEHOLDER_STATS. A sixth,
-- `by_category`, is included since it's nearly free in the same
-- query and is exactly what the plan suggests for a future "resources
-- by category" breakdown — not consumed by any UI yet, so it's inert
-- until a later milestone wants it; documented here rather than
-- added as a silent, unexplained extra field.
--
-- Design choices:
--   * LANGUAGE plpgsql, not the plain `sql` sketched in
--     stats.service.js's header — needed for the is_admin() guard
--     below; STABLE is preserved (no writes, safe to call inside a
--     read-only transaction).
--   * SECURITY DEFINER, mirroring the precedent already set by
--     handle_new_user() / sync_role_to_app_metadata() in
--     007_profiles_and_role_sync.sql: this function aggregates across
--     `profiles`, whose RLS (by design) otherwise limits a caller to
--     their own row, so a plain non-DEFINER function would only ever
--     report a `users` count of 0 or 1. search_path is pinned to
--     `public` for the same search-path-hijacking reason 007 already
--     documents for its own SECURITY DEFINER functions.
--   * Because SECURITY DEFINER bypasses RLS, the function checks
--     is_admin() itself as its very first step and raises rather than
--     silently returning partial/zeroed data — belt-and-suspenders on
--     top of this already being an admin-only page
--     (services/permissions.service.js#canAccessRoute()) and RPC
--     (no anonymous/student caller reaches this function today).
--
-- Prerequisites:
--   003_academic_structure.sql, 005_resource_architecture.sql, and
--   007_profiles_and_role_sync.sql must already be applied.
--
-- Run via: Supabase Dashboard -> SQL Editor -> New Query
-- Safe to re-run: CREATE OR REPLACE.
-- =============================================================


CREATE OR REPLACE FUNCTION get_vault_stats()
RETURNS json
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result json;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  SELECT json_build_object(
    'total_resources', (SELECT count(*) FROM resources WHERE is_active = TRUE),
    'subjects',        (SELECT count(*) FROM subjects  WHERE is_active = TRUE),
    'semesters',       (SELECT count(*) FROM semesters WHERE is_active = TRUE),
    'users',           (SELECT count(*) FROM profiles),
    'archives',        (SELECT count(*) FROM resources WHERE is_active = TRUE AND is_archive = TRUE),
    'by_category', (
      SELECT coalesce(json_agg(row_to_json(t)), '[]'::json)
      FROM (
        SELECT
          c.slug,
          c.name,
          count(r.id) FILTER (WHERE r.is_active = TRUE) AS resource_count
        FROM categories c
        LEFT JOIN resources r ON r.category_id = c.id
        GROUP BY c.id, c.slug, c.name, c.display_order
        ORDER BY c.display_order
      ) t
    )
  )
  INTO result;

  RETURN result;
END;
$$;

COMMENT ON FUNCTION get_vault_stats() IS
  'Admin Dashboard aggregate counts (Milestone 3.3.8). SECURITY DEFINER — '
  'aggregates only (no row-level data), guarded by an internal is_admin() '
  'check. Called from services/stats.service.js#getVaultStats().';


-- ─── Verify (informational — safe to run, as an admin) ────────────
--
-- SELECT get_vault_stats();


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP FUNCTION IF EXISTS get_vault_stats();
--
-- =============================================================
-- End of migration 010_vault_stats_rpc.sql
-- =============================================================

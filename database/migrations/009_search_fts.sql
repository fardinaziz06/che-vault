-- =============================================================
-- Migration: 009_search_fts.sql
-- ChE Vault — Milestone 3.3.7: Full-Text Search Preparation
-- =============================================================
-- Adds the generated `fts` column + GIN index that
-- services/search.service.js was written to depend on but that was
-- never actually shipped as a migration — see
-- ChE-Vault-Milestone-3_3-Architecture-Plan.md §2.4/§7.
--
-- Design choice — generated column vs. trigger:
--   `fts` is a native PostgreSQL GENERATED ALWAYS AS (...) STORED
--   column, so it can only be computed from columns on the
--   `resources` row itself (title / description / file_name) —
--   Postgres generated columns cannot reference other tables.
--   Matching a query like "fluid mechanics" against a resource
--   whose *subject* (not title) is Fluid Mechanics is instead
--   handled in services/search.service.js, which additionally
--   matches against resources_with_context's joined subject_name /
--   category_name columns via a plain ILIKE OR-clause alongside the
--   fts match on this column. A trigger-maintained tsvector could
--   fold subject/category text into `fts` itself, but that's a
--   meaningfully bigger, higher-risk change (extra triggers to keep
--   correct on every subject/category rename) for a dataset this
--   small — the hybrid approach gets the same practical result
--   ("search surfaces resources by subject, not just title") with
--   far less moving machinery. Revisit if this data set grows large
--   enough for the ILIKE half to become a real cost.
--
-- Weighting: title (A) > description (B) > file_name (C) — so a
-- match in the title ranks above the same term only appearing in
-- the description or original filename, via ts_rank in a future
-- "best match first" ordering if wanted.
--
-- Prerequisites:
--   005_resource_architecture.sql must already be applied.
--
-- Run via: Supabase Dashboard -> SQL Editor -> New Query
-- Safe to re-run: guarded with IF NOT EXISTS.
-- =============================================================


-- ─── 1. Generated tsvector column ─────────────────────────────────

ALTER TABLE resources
  ADD COLUMN IF NOT EXISTS fts tsvector
  GENERATED ALWAYS AS (
    setweight(to_tsvector('english', coalesce(title, '')),       'A') ||
    setweight(to_tsvector('english', coalesce(description, '')), 'B') ||
    setweight(to_tsvector('english', coalesce(file_name, '')),   'C')
  ) STORED;

COMMENT ON COLUMN resources.fts IS
  'Generated full-text search vector over title (weight A), description '
  '(weight B), and file_name (weight C). Maintained automatically by '
  'Postgres on every insert/update — never written to directly. '
  'services/search.service.js queries this via .textSearch(). Does not '
  'cover subject/category name matches — see this migration''s header.';


-- ─── 2. GIN index ──────────────────────────────────────────────────

CREATE INDEX IF NOT EXISTS idx_resources_fts
  ON resources USING GIN (fts);


-- ─── Verify (informational — safe to run) ────────────────────────
--
-- SELECT id, title, fts FROM resources LIMIT 5;
--
-- SELECT title FROM resources
--  WHERE fts @@ websearch_to_tsquery('english', 'heat exchanger');


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP INDEX IF EXISTS idx_resources_fts;
-- ALTER TABLE resources DROP COLUMN IF EXISTS fts;
--
-- =============================================================
-- End of migration 009_search_fts.sql
-- =============================================================

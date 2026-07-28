-- =============================================================
-- Migration: 008_config_consolidation.sql
-- ChE Vault — Milestone 3.3.1: Resource-Type & Category Config
-- Consolidation
-- =============================================================
-- Two small, independent, idempotent changes that both exist to
-- close the same class of gap: a value hardcoded in more than one
-- place, silently drifting out of sync. See
-- ChE-Vault-Milestone-3_3-Architecture-Plan.md §2.1 and §2.3 for
-- the full reasoning.
--
-- Changes:
--   1. categories.name: 'Lab' -> 'Lab Reports'
--      The UI-facing mock layer being retired this milestone always
--      called this category "Lab Reports"; the database's row still
--      said "Lab". Renaming the DB row (rather than special-casing
--      the display label in code) makes the database the single
--      source of truth for category display names, with nothing
--      left to keep in sync. `slug` ('lab') is intentionally left
--      untouched — see categories.slug's own column comment
--      ("never changes, even if the display name is edited later").
--
--   2. storage.buckets.allowed_mime_types (bucket 'resources'):
--      widened from 7 MIME types to the 11 matching the DB's own
--      resources.file_type CHECK constraint (which already allows
--      doc/ppt/xls/xlsx, added in an earlier milestone). Today's
--      bucket policy silently rejects four file types the app
--      otherwise claims to support. Re-running the exact
--      INSERT ... ON CONFLICT DO UPDATE from
--      006_storage_architecture.sql with the widened array is the
--      simplest correct fix — same idempotent pattern, not a new
--      mechanism.
--
-- Prerequisites:
--   003_academic_structure.sql, 005_resource_architecture.sql, and
--   006_storage_architecture.sql must already be applied.
--
-- Run via: Supabase Dashboard -> SQL Editor -> New Query
-- Safe to re-run: every statement below is idempotent.
-- =============================================================


-- ─── 1. categories: 'Lab' -> 'Lab Reports' ────────────────────────
-- Targets the fixed slug, not the current name, so this is safe to
-- run whether or not it has already been applied.

UPDATE categories
   SET name = 'Lab Reports'
 WHERE slug = 'lab'
   AND name <> 'Lab Reports';


-- ─── 2. storage.buckets: widen allowed_mime_types to 11 types ─────
-- Identical shape to 006_storage_architecture.sql's own bucket
-- upsert — only the allowed_mime_types array has changed (four
-- MIME types added: doc, ppt, xls, xlsx). public / file_size_limit
-- are re-asserted rather than omitted, so this migration is a
-- complete, standalone statement of the bucket's intended config —
-- no need to cross-reference 006 to know the full picture.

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


-- ─── Verify (informational — safe to run) ────────────────────────
--
-- SELECT slug, name FROM categories ORDER BY display_order;
--
-- SELECT id, allowed_mime_types FROM storage.buckets WHERE id = 'resources';


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- UPDATE categories SET name = 'Lab' WHERE slug = 'lab';
--
-- UPDATE storage.buckets SET allowed_mime_types = ARRAY[
--   'application/pdf',
--   'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
--   'application/vnd.openxmlformats-officedocument.presentationml.presentation',
--   'image/jpeg',
--   'image/png',
--   'application/zip',
--   'application/x-zip-compressed'
-- ] WHERE id = 'resources';
--
-- =============================================================
-- End of migration 008_config_consolidation.sql
-- =============================================================

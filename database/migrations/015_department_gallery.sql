-- =============================================================
-- Migration: 015_department_gallery.sql
-- ChE Vault — Sprint 3 Phase 1: Department Gallery
--             Database + Storage Foundation
-- =============================================================
-- Introduces the data layer for the Department Gallery — a very
-- lightweight "preserve department memories" feature, deliberately
-- NOT a professional photo-management system:
--
--   gallery_memories   (one row per named memory, e.g. "Department
--                        Night 2026" — the organizing concept)
--       └── gallery_media   (any mixture of images / videos / links
--                            belonging to that memory)
--
-- There are no albums, tags, captions, reactions, favorites,
-- comments, analytics, or per-media titles — see the two CREATE
-- TABLE blocks below for the complete, deliberately small column
-- list. Do not treat the absence of those columns as an oversight.
--
-- This migration also provisions the dedicated "gallery" Supabase
-- Storage bucket that gallery_media.url points into for uploaded
-- images/videos (external links store their URL directly instead —
-- see gallery_media.url's own comment below), plus Row Level
-- Security for both the two tables and the bucket's objects.
--
-- This migration ONLY creates database structure and storage
-- configuration. No UI, no gallery.service.js, no public/admin
-- pages, no routing, no components — those are later phases. No
-- changes are made to academic_years / semesters / subjects /
-- categories / resources / batches / students / profiles /
-- authentication, and no previous migration is edited in place.
--
-- Prerequisites: 003_academic_structure.sql (is_admin(),
-- set_updated_at()) and 011_storage_rls_repair.sql (is_super_admin(),
-- and — importantly — the bucket-agnostic "storage_full_access_
-- super_admin" policy on storage.objects) must already be applied.
-- Neither function is redefined here: by migration 015, both have
-- been idempotently (re-)created at least once via CREATE OR REPLACE
-- (003 → 007 → 011 for is_admin(); 006 → 011 for is_super_admin()),
-- so — same as 013/014, which also call is_admin() without
-- redeclaring it — this file simply reuses them, on the assumption
-- migrations run in order as database/README.md instructs. This
-- migration is otherwise independent of 004-010 and 012-014.
--
-- Run order: execute this file once against your Supabase project
-- via the SQL editor (Dashboard → SQL Editor → New query), after 003
-- and 011 above. Safe to re-run: every statement below is idempotent.
-- =============================================================


-- ─── 1. gallery_memories ────────────────────────────────────────
-- One row per named memory ("Department Night 2026"). The title is
-- the entire organizing concept for this feature — deliberately no
-- description, cover image, date, or visibility columns; "Do not add
-- unnecessary metadata" per the feature spec.

CREATE TABLE IF NOT EXISTS gallery_memories (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  title       TEXT        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT gallery_memories_title_not_blank
    CHECK (btrim(title) <> '')
);

COMMENT ON TABLE  gallery_memories IS
  'Department Gallery (Sprint 3 Phase 1). One row per named memory, e.g. '
  '"Department Night 2026" — the sole organizing concept for this feature. '
  'No albums/tags/captions/description exist by design; see this table''s '
  'child, gallery_media, for the images/videos/links it contains.';
COMMENT ON COLUMN gallery_memories.title IS
  'Required, non-blank display name for the memory. The only metadata this '
  'table carries.';


-- ─── 2. gallery_media ───────────────────────────────────────────
-- Any mixture of images / videos / external links belonging to one
-- memory. Intentionally has no updated_at, caption, or title of its
-- own — a media item is added once and is not independently edited;
-- "There are NO ... per-media titles" per the feature spec.

CREATE TABLE IF NOT EXISTS gallery_media (
  id          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  memory_id   UUID        NOT NULL REFERENCES gallery_memories(id) ON DELETE CASCADE,
  media_type  TEXT        NOT NULL,
  url         TEXT        NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),

  -- ── Validation ──────────────────────────────────────────────
  CONSTRAINT gallery_media_media_type_check
    CHECK (media_type = lower(media_type) AND media_type IN ('image', 'video', 'link')),

  CONSTRAINT gallery_media_url_not_blank
    CHECK (btrim(url) <> '')
);

COMMENT ON TABLE  gallery_media IS
  'Department Gallery (Sprint 3 Phase 1). One row per image / video / '
  'external link inside a gallery_memories memory. ON DELETE CASCADE on '
  'memory_id — a media row has no meaning without its memory, same '
  'precedent as resources.subject_id in migration 005. No updated_at: '
  'unlike gallery_memories, a media row is write-once (add/delete only).';
COMMENT ON COLUMN gallery_media.memory_id IS
  'The memory this media item belongs to. ON DELETE CASCADE — deleting a '
  'memory deletes its media rows too, so no gallery_media row can ever be '
  'orphaned (per the feature spec: "Deleting a memory must not leave '
  'orphaned media"). Note this only removes the *rows*; the underlying '
  'Storage objects are a separate delete a future gallery.service.js must '
  'also perform — same two-step precedent as resources + the "resources" '
  'bucket (nothing in this project cascades a Postgres delete into '
  'Storage automatically).';
COMMENT ON COLUMN gallery_media.media_type IS
  'Exactly one of ''image'' | ''video'' | ''link'' — no other values, and no '
  'per-type subtypes. Plain TEXT + CHECK rather than an ENUM, matching the '
  'majority convention already used by semesters.semester_type (003) and '
  'resources.file_type (005); subjects.course_type (004) is this '
  'project''s only ENUM and was not treated as the pattern to repeat.';
COMMENT ON COLUMN gallery_media.url IS
  'Dual meaning based on media_type, per the feature spec: for ''image''/'
  '''video'' rows, the Supabase Storage path inside the "gallery" bucket '
  '(Section 6 below) — analogous to resources.storage_path (005), but not '
  'UNIQUE the way that column is, since this one also has to hold plain '
  'external URLs for ''link'' rows, and two different memories '
  'legitimately sharing one external link is not an error worth blocking. '
  'For ''link'' rows, the external URL directly — nothing is written to '
  'the "gallery" bucket for these.';


-- ─── 3. updated_at trigger ───────────────────────────────────────
-- Reuses the shared set_updated_at() function created in
-- 003_academic_structure.sql — not redefined here, same "one trigger
-- function, many tables" precedent 007/013 already follow. Only
-- gallery_memories needs this; gallery_media has no updated_at column
-- (see Section 2).

DROP TRIGGER IF EXISTS trg_gallery_memories_updated_at ON gallery_memories;
CREATE TRIGGER trg_gallery_memories_updated_at
  BEFORE UPDATE ON gallery_memories
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();


-- ─── 4. Indexes ──────────────────────────────────────────────────
-- Exactly the one index this design currently needs: Postgres does
-- not automatically index a foreign-key column, and "every media item
-- belonging to one memory" (the one access pattern this feature's
-- goal describes — opening a memory and seeing its contents) is a
-- lookup by memory_id. No index on gallery_memories itself (e.g. by
-- title or created_at) and no other gallery_media index — there is no
-- confirmed access pattern for either yet, since the page/service
-- layer that would establish one is an explicitly later phase; "Do
-- not add speculative indexes" per the feature spec.

CREATE INDEX IF NOT EXISTS idx_gallery_media_memory_id
  ON gallery_media(memory_id);


-- ─── 5. Row Level Security — gallery_memories / gallery_media ────
-- Identical shape to every other table in this project (academic_years
-- / semesters / subjects / resources / batches / students):
--   SELECT               → public (anon)
--   INSERT/UPDATE/DELETE → Admin / Super Admin (is_admin())
-- Reuses is_admin() as-is — no new permission system, per the feature
-- spec.

ALTER TABLE gallery_memories ENABLE ROW LEVEL SECURITY;
ALTER TABLE gallery_media    ENABLE ROW LEVEL SECURITY;

-- gallery_memories policies
DROP POLICY IF EXISTS "gallery_memories_select_public" ON gallery_memories;
CREATE POLICY "gallery_memories_select_public"
  ON gallery_memories FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "gallery_memories_insert_admin" ON gallery_memories;
CREATE POLICY "gallery_memories_insert_admin"
  ON gallery_memories FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "gallery_memories_update_admin" ON gallery_memories;
CREATE POLICY "gallery_memories_update_admin"
  ON gallery_memories FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "gallery_memories_delete_admin" ON gallery_memories;
CREATE POLICY "gallery_memories_delete_admin"
  ON gallery_memories FOR DELETE
  USING (is_admin());

-- gallery_media policies
DROP POLICY IF EXISTS "gallery_media_select_public" ON gallery_media;
CREATE POLICY "gallery_media_select_public"
  ON gallery_media FOR SELECT USING (TRUE);

DROP POLICY IF EXISTS "gallery_media_insert_admin" ON gallery_media;
CREATE POLICY "gallery_media_insert_admin"
  ON gallery_media FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "gallery_media_update_admin" ON gallery_media;
CREATE POLICY "gallery_media_update_admin"
  ON gallery_media FOR UPDATE
  USING (is_admin());

DROP POLICY IF EXISTS "gallery_media_delete_admin" ON gallery_media;
CREATE POLICY "gallery_media_delete_admin"
  ON gallery_media FOR DELETE
  USING (is_admin());


-- ─── 6. The "gallery" Storage bucket ─────────────────────────────
-- A dedicated bucket for gallery uploads — NOT the "resources" bucket
-- (academic files; unrelated content) and NOT the "images" bucket
-- (book covers/thumbnails — and, per a read-only check of every prior
-- migration, a bucket that JS code in services/storage.service.js and
-- config/supabase.config.js references but that no migration has ever
-- actually created a storage.buckets row or any RLS policy for; that
-- gap is exactly the "incomplete images bucket precedent" this
-- feature's spec says not to follow). This section instead mirrors
-- 006_storage_architecture.sql's "resources" bucket end-to-end: a
-- real bucket row plus real, scoped RLS policies (Section 7), so
-- "gallery" starts from day one in the same actually-working state
-- "resources" is in as of 011, not the state "images" has been left in.
--
-- public = TRUE: same public-read reasoning as "resources" (006) —
-- gallery_memories/gallery_media rows are already public-SELECT
-- (Section 5), so gating the file bytes behind auth while the rows
-- describing them are open to everyone would not add real privacy,
-- only friction.
--
-- file_size_limit / allowed_mime_types: unlike "resources", there is
-- no resources.file_size / resources.file_type CHECK this bucket's
-- config can be derived from — gallery_media intentionally carries no
-- file-size or file-type column (Section 2). The values below are
-- this migration's own considered Phase 1 defaults, not read from
-- anywhere else in the project:
--   • allowed_mime_types reuses config/supabase.config.js's existing
--     ALLOWED_MIME_TYPES.image list verbatim (image/jpeg, image/png,
--     image/webp, image/gif) for the 'image' media_type, and adds the
--     three video containers a phone/camera recording is most likely
--     to already be in (video/mp4, video/quicktime, video/webm) for
--     'video'. 'link' rows never touch this bucket at all (Section 2).
--   • file_size_limit is set higher than "resources"'s 25MB
--     (26214400 bytes) — 100MB (104857600 bytes) — since a short
--     event video clip routinely exceeds a document's 25MB ceiling.
--     There is no app-level guard in front of this yet (no upload
--     service exists until a later phase), so this bucket-level cap
--     is currently the ONLY size guard, not defense-in-depth behind
--     an existing one the way "resources"'s bucket config is.
-- A later phase's config/storage.config.js-style file (once
-- gallery.service.js exists) can tune either array without touching
-- this migration.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'gallery',
  'gallery',
  TRUE,
  104857600,
  ARRAY[
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'video/mp4',
    'video/quicktime',
    'video/webm'
  ]
)
ON CONFLICT (id) DO UPDATE SET
  public              = EXCLUDED.public,
  file_size_limit     = EXCLUDED.file_size_limit,
  allowed_mime_types  = EXCLUDED.allowed_mime_types;


-- ─── 7. Row Level Security — storage.objects (gallery bucket) ────
-- RLS is already enabled on storage.objects by 006/011; the ALTER
-- below is the same no-op safety net 006 itself documents, kept here
-- so this migration reads correctly standalone.
--
-- Policy matrix (identical shape to "resources" in 006/011):
--
--   Role         | SELECT (read) | INSERT (upload) | UPDATE (replace) | DELETE
--   ------------ | -------------- | ---------------- | ------------------ | ------
--   Public/Student | ✅ (public)  | ❌               | ❌                 | ❌
--   Admin        | ✅ (public)    | ✅ (gallery bucket only) | ✅ (gallery bucket only) | ✅ (gallery bucket only)
--   Super Admin  | ✅ (everywhere)| ✅ (everywhere)  | ✅ (everywhere)    | ✅ (everywhere)
--
-- No new Super Admin policy is created here. 006_storage_architecture.sql
-- already created "storage_full_access_super_admin" — FOR ALL USING
-- (is_super_admin()), with no bucket_id condition at all — so it
-- already covers every bucket that exists now or is created later,
-- including "gallery" the moment the INSERT above runs. Postgres OR's
-- every permissive policy that matches a command together, so this is
-- strictly additive: a super_admin already has full "gallery" access
-- through that existing policy, and adding a second, gallery-scoped
-- super_admin policy here would be a redundant no-op at best. Only the
-- Admin-scoped (is_admin(), bucket_id = 'gallery') policies and the
-- public SELECT policy are new.
-- Everyone (including anonymous visitors) may read any object in the
-- gallery bucket — matches the public-read pattern already used by
-- both gallery tables (Section 5) and the "resources" bucket (006).
DROP POLICY IF EXISTS "gallery_bucket_select_all" ON storage.objects;
CREATE POLICY "gallery_bucket_select_all"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'gallery');

-- Admin / Super Admin may upload new objects into the gallery bucket.
DROP POLICY IF EXISTS "gallery_bucket_insert_admin" ON storage.objects;
CREATE POLICY "gallery_bucket_insert_admin"
  ON storage.objects FOR INSERT
  WITH CHECK (bucket_id = 'gallery' AND is_admin());

-- Admin / Super Admin may replace (upsert-overwrite) objects in the
-- gallery bucket.
DROP POLICY IF EXISTS "gallery_bucket_update_admin" ON storage.objects;
CREATE POLICY "gallery_bucket_update_admin"
  ON storage.objects FOR UPDATE
  USING (bucket_id = 'gallery' AND is_admin())
  WITH CHECK (bucket_id = 'gallery' AND is_admin());

-- Admin / Super Admin may delete objects from the gallery bucket.
DROP POLICY IF EXISTS "gallery_bucket_delete_admin" ON storage.objects;
CREATE POLICY "gallery_bucket_delete_admin"
  ON storage.objects FOR DELETE
  USING (bucket_id = 'gallery' AND is_admin());


-- ─── Verify (informational — safe to run) ────────────────────────
-- Uncomment to confirm everything landed correctly:
--
-- SELECT column_name, data_type, is_nullable, column_default
-- FROM   information_schema.columns
-- WHERE  table_name IN ('gallery_memories', 'gallery_media')
-- ORDER  BY table_name, ordinal_position;
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'public' AND tablename IN ('gallery_memories', 'gallery_media')
-- ORDER  BY tablename, policyname;
-- -- Expect 4 rows per table: {table}_select_public, {table}_insert_admin,
-- -- {table}_update_admin, {table}_delete_admin.
--
-- SELECT id, name, public, file_size_limit, allowed_mime_types
-- FROM   storage.buckets
-- WHERE  id = 'gallery';
--
-- SELECT policyname, cmd, qual, with_check
-- FROM   pg_policies
-- WHERE  schemaname = 'storage' AND tablename = 'objects'
-- ORDER  BY policyname;
-- -- Expect the 5 pre-existing "resources"/global policies from 006/011
-- -- PLUS 4 new gallery_bucket_* policies = 9 total. No new super-admin
-- -- policy — storage_full_access_super_admin (006) is still the only
-- -- super_admin policy, and it already applies here (see Section 7).
--
-- -- Confirm cascade delete leaves no orphaned media:
-- -- WITH m AS (INSERT INTO gallery_memories (title) VALUES ('Verify Memory') RETURNING id)
-- -- INSERT INTO gallery_media (memory_id, media_type, url)
-- --   SELECT id, 'link', 'https://example.com' FROM m;
-- -- DELETE FROM gallery_memories WHERE title = 'Verify Memory';
-- -- SELECT count(*) FROM gallery_media WHERE memory_id NOT IN (SELECT id FROM gallery_memories);
-- -- Expect: 0 (no orphans; the row was cascade-deleted, not left behind)


-- ─── Rollback (reference only — do NOT run unless reverting) ─────
--
-- DROP POLICY IF EXISTS "gallery_bucket_delete_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "gallery_bucket_update_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "gallery_bucket_insert_admin" ON storage.objects;
-- DROP POLICY IF EXISTS "gallery_bucket_select_all"   ON storage.objects;
-- DELETE FROM storage.buckets WHERE id = 'gallery';
--   -- ⚠ Only delete the bucket row if it is also empty of objects —
--   -- Supabase refuses to delete a non-empty bucket via the dashboard,
--   -- and deleting via SQL while objects remain leaves orphaned files
--   -- with no bucket reference. Remove all objects first if reverting.
--   -- storage_full_access_super_admin and every "resources" policy
--   -- (006/011) are NOT touched here — this migration never owned them.
--
-- DROP TABLE IF EXISTS gallery_media    CASCADE;
-- DROP TABLE IF EXISTS gallery_memories CASCADE;
--   -- CASCADE here drops gallery_media's FK/dependent objects, not
--   -- gallery_memories' *rows* — this is schema rollback, not the
--   -- runtime ON DELETE CASCADE behavior from Section 2.
--
-- =============================================================
-- End of migration 015_department_gallery.sql
-- =============================================================

-- =============================================================
-- Migration: 026_vault_folder_archive_architecture.sql
-- ChE Vault — Folder-first Vault + batch snapshot archive
-- =============================================================
-- This migration changes only the resource-organization layer.
--
-- ACTIVE VAULT
--   Category → Academic Year → Semester → Custom Folder → Resource
--
-- LAB
--   Lab → Lab Reports / Quiz Notes / Lab & Quiz Questions
--       → Academic Year → Semester → Custom Folder → Resource
--
-- ARCHIVE
--   Archive → Batch 25 / Batch 24 / ...
--       → Category → Academic Year → Semester → Folder → Resource
--
-- Subjects remain part of the academic system and may remain attached to
-- a resource as OPTIONAL metadata. They no longer determine Vault
-- navigation and deleting a subject no longer deletes a resource.
--
-- IMPORTANT:
--   * Historical migrations are not edited.
--   * Existing Storage objects are NOT copied or reorganized.
--   * Existing resources are assigned compatibility folders so nothing
--     disappears from the Vault after the schema change.
--   * Existing archived resources are imported into batch snapshots based
--     on their legacy archive_year value.
--   * Partial unique indexes used by the idempotent upserts are targeted
--     explicitly with matching WHERE predicates (PostgreSQL requires this
--     for ON CONFLICT to match a partial unique index).
-- =============================================================

BEGIN;

-- ─── 1. Categories ───────────────────────────────────────────────

UPDATE public.categories
SET name = 'Lab',
    description = 'Lab reports, quiz notes, and lab & quiz questions',
    updated_at = now()
WHERE slug = 'lab';

INSERT INTO public.categories (name, slug, description, display_order)
VALUES (
  'Assignment & Others',
  'assignment_others',
  'Assignments, handouts, miscellaneous academic materials, and other useful resources',
  7
)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    display_order = EXCLUDED.display_order,
    updated_at = now();

-- Suggested Videos was previously display_order 7; move it after the
-- new Assignment & Others category without changing its stable slug.
UPDATE public.categories
SET display_order = 8,
    updated_at = now()
WHERE slug = 'suggested_videos';

-- ─── 2. Folder model ─────────────────────────────────────────────

CREATE TABLE IF NOT EXISTS public.resource_folders (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name              TEXT        NOT NULL,
  parent_folder_id  UUID        REFERENCES public.resource_folders(id) ON DELETE RESTRICT,
  category_id       UUID        NOT NULL REFERENCES public.categories(id) ON DELETE RESTRICT,
  academic_year_id  UUID        REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  semester_id       UUID        REFERENCES public.semesters(id) ON DELETE RESTRICT,
  is_system_folder  BOOLEAN     NOT NULL DEFAULT FALSE,
  system_key        TEXT,
  created_by        UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT resource_folders_name_not_blank
    CHECK (btrim(name) <> ''),

  CONSTRAINT resource_folders_system_key_shape
    CHECK (system_key IS NULL OR system_key ~ '^[a-z0-9_]+$'),

  CONSTRAINT resource_folders_system_consistency
    CHECK (
      (is_system_folder = FALSE AND system_key IS NULL)
      OR
      (is_system_folder = TRUE AND system_key IS NOT NULL)
    ),

  -- A fixed Lab section sits above the academic context. Normal and
  -- custom folders are placed at a specific academic year + semester.
  CONSTRAINT resource_folders_context_consistency
    CHECK (
      (is_system_folder = TRUE AND academic_year_id IS NULL AND semester_id IS NULL)
      OR
      (is_system_folder = FALSE AND academic_year_id IS NOT NULL AND semester_id IS NOT NULL)
    )
);

-- Custom Lab folders are required to descend from a fixed Lab section; the
-- validation trigger below also checks this for nested folder moves.
CREATE UNIQUE INDEX IF NOT EXISTS uq_resource_folders_name_location
  ON public.resource_folders (
    category_id,
    academic_year_id,
    semester_id,
    COALESCE(parent_folder_id, '00000000-0000-0000-0000-000000000000'::uuid),
    lower(name)
  );

CREATE UNIQUE INDEX IF NOT EXISTS uq_resource_folders_system_key
  ON public.resource_folders (category_id, system_key)
  WHERE is_system_folder = TRUE;

CREATE INDEX IF NOT EXISTS idx_resource_folders_category_context
  ON public.resource_folders (category_id, academic_year_id, semester_id);

CREATE INDEX IF NOT EXISTS idx_resource_folders_parent
  ON public.resource_folders (parent_folder_id);

DROP TRIGGER IF EXISTS trg_resource_folders_updated_at ON public.resource_folders;
CREATE TRIGGER trg_resource_folders_updated_at
  BEFORE UPDATE ON public.resource_folders
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE OR REPLACE FUNCTION public.prevent_system_resource_folder_mutation()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  IF TG_OP IN ('UPDATE', 'DELETE') AND OLD.is_system_folder THEN
    RAISE EXCEPTION 'System Vault folders cannot be renamed, moved, or deleted.'
      USING ERRCODE = '42501';
  END IF;
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_resource_folders_protect_system ON public.resource_folders;
CREATE TRIGGER trg_resource_folders_protect_system
  BEFORE UPDATE OR DELETE ON public.resource_folders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_system_resource_folder_mutation();

CREATE OR REPLACE FUNCTION public.validate_resource_folder_parent()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  parent_row public.resource_folders%ROWTYPE;
  cursor_row public.resource_folders%ROWTYPE;
  category_slug TEXT;
  found_lab_system BOOLEAN := FALSE;
  depth INTEGER := 0;
BEGIN
  SELECT slug INTO category_slug
  FROM public.categories
  WHERE id = NEW.category_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Vault folder category does not exist.' USING ERRCODE = '23503';
  END IF;

  IF NEW.is_system_folder AND category_slug <> 'lab' THEN
    RAISE EXCEPTION 'System Vault folders are reserved for the Lab category.' USING ERRCODE = '23514';
  END IF;

  IF NEW.parent_folder_id IS NULL THEN
    IF category_slug = 'lab' AND NOT NEW.is_system_folder THEN
      RAISE EXCEPTION 'Lab folders must remain inside one of the fixed Lab sections.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO parent_row
  FROM public.resource_folders
  WHERE id = NEW.parent_folder_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Parent Vault folder does not exist.' USING ERRCODE = '23503';
  END IF;

  IF parent_row.category_id <> NEW.category_id THEN
    RAISE EXCEPTION 'A Vault folder parent must stay within the same category.'
      USING ERRCODE = '23514';
  END IF;

  IF NOT parent_row.is_system_folder
     AND (parent_row.academic_year_id IS DISTINCT FROM NEW.academic_year_id
          OR parent_row.semester_id IS DISTINCT FROM NEW.semester_id) THEN
    RAISE EXCEPTION 'A Vault folder parent must stay within the same academic year and semester.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.is_system_folder AND parent_row.is_system_folder THEN
    RAISE EXCEPTION 'System Lab sections cannot contain other system sections.' USING ERRCODE = '23514';
  END IF;

  IF NEW.id = parent_row.id THEN
    RAISE EXCEPTION 'A Vault folder cannot be its own parent.' USING ERRCODE = '23514';
  END IF;

  -- Every non-system Lab folder must remain somewhere below one of the
  -- three fixed Lab section roots, even when it is nested several levels deep.
  IF category_slug = 'lab' AND NOT NEW.is_system_folder THEN
    cursor_row := parent_row;
    WHILE cursor_row IS NOT NULL LOOP
      depth := depth + 1;
      IF depth > 1000 THEN
        RAISE EXCEPTION 'Vault folder nesting is too deep.' USING ERRCODE = '54001';
      END IF;

      IF cursor_row.is_system_folder THEN
        found_lab_system := TRUE;
        EXIT;
      END IF;

      IF cursor_row.parent_folder_id IS NULL THEN
        EXIT;
      END IF;

      SELECT * INTO cursor_row
      FROM public.resource_folders
      WHERE id = cursor_row.parent_folder_id;
    END LOOP;

    IF NOT found_lab_system THEN
      RAISE EXCEPTION 'Lab folders must remain inside one of the fixed Lab sections.' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_resource_folders_validate_parent ON public.resource_folders;
CREATE TRIGGER trg_resource_folders_validate_parent
  BEFORE INSERT OR UPDATE OF parent_folder_id, category_id, academic_year_id, semester_id
  ON public.resource_folders
  FOR EACH ROW EXECUTE FUNCTION public.validate_resource_folder_parent();

CREATE OR REPLACE FUNCTION public.prevent_resource_folder_cycle()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  cursor_id UUID := NEW.parent_folder_id;
  depth INTEGER := 0;
BEGIN
  WHILE cursor_id IS NOT NULL LOOP
    IF cursor_id = NEW.id THEN
      RAISE EXCEPTION 'A Vault folder cannot be moved inside one of its descendants.' USING ERRCODE = '23514';
    END IF;

    depth := depth + 1;
    IF depth > 1000 THEN
      RAISE EXCEPTION 'Vault folder nesting is too deep.' USING ERRCODE = '54001';
    END IF;

    SELECT parent_folder_id INTO cursor_id
    FROM public.resource_folders
    WHERE id = cursor_id;

    EXIT WHEN NOT FOUND;
  END LOOP;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_resource_folders_prevent_cycle ON public.resource_folders;
CREATE TRIGGER trg_resource_folders_prevent_cycle
  BEFORE INSERT OR UPDATE OF parent_folder_id ON public.resource_folders
  FOR EACH ROW EXECUTE FUNCTION public.prevent_resource_folder_cycle();

-- ─── 3. Resource location relationship ───────────────────────────

ALTER TABLE public.resources
  ADD COLUMN IF NOT EXISTS folder_id UUID;

-- Subjects are now optional metadata. Resource location comes from the
-- folder, so removing a subject must never remove the resource itself.
ALTER TABLE public.resources
  ALTER COLUMN subject_id DROP NOT NULL;

ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_subject_id_fkey;

ALTER TABLE public.resources
  ADD CONSTRAINT resources_subject_id_fkey
  FOREIGN KEY (subject_id)
  REFERENCES public.subjects(id)
  ON DELETE SET NULL;

ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_archive_consistency;
ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_archive_year_range;

-- The archive-state constraint may already exist in a database that has
-- partially/fully applied this migration. PostgreSQL does not support
-- `ADD CONSTRAINT IF NOT EXISTS`, so use a catalog guard while keeping the
-- intended constraint definition unchanged.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_constraint
    WHERE conname = 'resources_archive_state_check'
      AND conrelid = 'public.resources'::regclass
  ) THEN
    ALTER TABLE public.resources
      ADD CONSTRAINT resources_archive_state_check
      CHECK (archive_year IS NULL OR archive_year BETWEEN 2000 AND 2100);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_resources_folder_id
  ON public.resources(folder_id);

ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_folder_id_fkey;

ALTER TABLE public.resources
  ADD CONSTRAINT resources_folder_id_fkey
  FOREIGN KEY (folder_id)
  REFERENCES public.resource_folders(id)
  ON DELETE RESTRICT;

-- Archived resources retain their historical location in archive_resources /
-- archive_folders, so the live resource row is allowed to release its active
-- folder relationship. That keeps active folder deletion independent from
-- historical snapshots and makes restore able to rebuild the location later.
ALTER TABLE public.resources
  ALTER COLUMN folder_id DROP NOT NULL;

-- ─── 4. Fixed Lab system sections ────────────────────────────────

INSERT INTO public.resource_folders (
  name, category_id, is_system_folder, system_key
)
SELECT v.name, c.id, TRUE, v.system_key
FROM public.categories c
CROSS JOIN (
  VALUES
    ('Lab Reports', 'lab_reports'),
    ('Quiz Notes', 'quiz_notes'),
    ('Lab & Quiz Questions', 'lab_quiz_questions')
) AS v(name, system_key)
WHERE c.slug = 'lab'
ON CONFLICT (category_id, system_key) WHERE is_system_folder = TRUE DO UPDATE
SET name = EXCLUDED.name,
    updated_at = now();

-- ─── 5. Compatibility folders for every existing resource ───────
--
-- Existing subject navigation is preserved as ordinary custom folders.
-- Example:
--   Books / 2nd Year / Odd Semester / Thermodynamics
--
-- Existing Lab resources retain a fixed Lab Reports parent:
--   Lab / Lab Reports / 2nd Year / Odd Semester / Thermodynamics

INSERT INTO public.resource_folders (
  name,
  parent_folder_id,
  category_id,
  academic_year_id,
  semester_id,
  is_system_folder,
  system_key
)
SELECT DISTINCT
  s.name,
  CASE WHEN c.slug = 'lab' THEN lab_root.id ELSE NULL END,
  c.id,
  ay.id,
  sem.id,
  FALSE,
  NULL
FROM public.resources r
JOIN public.categories c ON c.id = r.category_id
JOIN public.subjects s ON s.id = r.subject_id
JOIN public.semesters sem ON sem.id = s.semester_id
JOIN public.academic_years ay ON ay.id = sem.academic_year_id
LEFT JOIN public.resource_folders lab_root
  ON lab_root.category_id = c.id
 AND lab_root.is_system_folder = TRUE
 AND lab_root.system_key = 'lab_reports'
WHERE s.id IS NOT NULL
ON CONFLICT DO NOTHING;

UPDATE public.resources r
SET folder_id = f.id
FROM public.subjects s
JOIN public.semesters sem ON sem.id = s.semester_id
JOIN public.academic_years ay ON ay.id = sem.academic_year_id
JOIN public.resource_folders f
  ON f.academic_year_id = ay.id
 AND f.semester_id = sem.id
 AND lower(f.name) = lower(s.name)
JOIN public.categories c
  ON c.id = f.category_id
LEFT JOIN public.resource_folders lab_root
  ON lab_root.category_id = c.id
 AND lab_root.is_system_folder = TRUE
 AND lab_root.system_key = 'lab_reports'
WHERE r.subject_id = s.id
  AND r.category_id = c.id
  AND r.folder_id IS NULL
  AND (
      (c.slug <> 'lab' AND f.parent_folder_id IS NULL)
      OR
      (c.slug = 'lab' AND f.parent_folder_id = lab_root.id)
    );

-- Every existing active resource should have an application-level location.
-- The live column remains nullable because archived resources intentionally
-- release their active folder relationship after being snapshotted.
-- Validate resource/category/folder/subject alignment on future writes.
CREATE OR REPLACE FUNCTION public.validate_resource_location()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  folder_row public.resource_folders%ROWTYPE;
  subject_semester UUID;
BEGIN
  -- Archived rows intentionally release their active folder relationship.
  -- Their historical location lives in archive_folders/archive_resources.
  IF NEW.is_archive = TRUE AND NEW.folder_id IS NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.folder_id IS NULL THEN
    RAISE EXCEPTION 'Active resources must have a Vault folder.' USING ERRCODE = '23514';
  END IF;

  SELECT * INTO folder_row
  FROM public.resource_folders
  WHERE id = NEW.folder_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resource folder does not exist.' USING ERRCODE = '23503';
  END IF;

  IF folder_row.is_system_folder THEN
    RAISE EXCEPTION 'Resources cannot be attached directly to a system folder.'
      USING ERRCODE = '23514';
  END IF;

  IF folder_row.category_id <> NEW.category_id THEN
    RAISE EXCEPTION 'Resource category and folder category must match.'
      USING ERRCODE = '23514';
  END IF;

  IF NEW.subject_id IS NOT NULL THEN
    SELECT semester_id INTO subject_semester
    FROM public.subjects
    WHERE id = NEW.subject_id;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Resource subject does not exist.' USING ERRCODE = '23503';
    END IF;

    IF subject_semester <> folder_row.semester_id THEN
      RAISE EXCEPTION 'Resource subject and folder semester must match.'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_resources_validate_location ON public.resources;
CREATE TRIGGER trg_resources_validate_location
  BEFORE INSERT OR UPDATE OF folder_id, category_id, subject_id, is_archive
  ON public.resources
  FOR EACH ROW EXECUTE FUNCTION public.validate_resource_location();

-- ─── 6. Batch archive snapshot model ─────────────────────────────

CREATE TABLE IF NOT EXISTS public.archive_batches (
  id           UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  name         TEXT        NOT NULL UNIQUE,
  batch_number SMALLINT    UNIQUE,
  created_by   UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT archive_batches_name_not_blank
    CHECK (btrim(name) <> ''),
  CONSTRAINT archive_batches_number_range
    CHECK (batch_number IS NULL OR batch_number BETWEEN 1 AND 100)
);

CREATE TABLE IF NOT EXISTS public.archive_folders (
  id                       UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_batch_id         UUID        NOT NULL REFERENCES public.archive_batches(id) ON DELETE CASCADE,
  source_folder_id         UUID        REFERENCES public.resource_folders(id) ON DELETE SET NULL,
  parent_archive_folder_id UUID        REFERENCES public.archive_folders(id) ON DELETE CASCADE,
  name                     TEXT        NOT NULL,
  category_id              UUID        REFERENCES public.categories(id) ON DELETE RESTRICT,
  academic_year_id        UUID        REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  semester_id             UUID        REFERENCES public.semesters(id) ON DELETE RESTRICT,
  is_system_folder         BOOLEAN     NOT NULL DEFAULT FALSE,
  system_key               TEXT,
  created_at               TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT archive_folders_name_not_blank
    CHECK (btrim(name) <> '')
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_archive_folders_source
  ON public.archive_folders (archive_batch_id, source_folder_id)
  WHERE source_folder_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.archive_resources (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  archive_batch_id   UUID        NOT NULL REFERENCES public.archive_batches(id) ON DELETE CASCADE,
  archive_folder_id  UUID        NOT NULL REFERENCES public.archive_folders(id) ON DELETE RESTRICT,
  source_resource_id UUID        REFERENCES public.resources(id) ON DELETE SET NULL,

  title              TEXT        NOT NULL,
  description        TEXT,
  file_name          TEXT,
  file_type          TEXT,
  file_size          BIGINT,
  storage_path       TEXT,
  external_url       TEXT,
  category_id        UUID        REFERENCES public.categories(id) ON DELETE SET NULL,
  subject_id         UUID        REFERENCES public.subjects(id) ON DELETE SET NULL,
  uploaded_by        UUID        REFERENCES auth.users(id) ON DELETE SET NULL,
  upload_date        TIMESTAMPTZ,
  archived_at        TIMESTAMPTZ NOT NULL DEFAULT now(),

  CONSTRAINT archive_resources_title_not_blank
    CHECK (btrim(title) <> ''),
  CONSTRAINT archive_resources_has_content
    CHECK (storage_path IS NOT NULL OR external_url IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_archive_resources_batch_source
  ON public.archive_resources (archive_batch_id, source_resource_id)
  WHERE source_resource_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_archive_folders_batch
  ON public.archive_folders (archive_batch_id, category_id, academic_year_id, semester_id);

CREATE INDEX IF NOT EXISTS idx_archive_resources_batch_folder
  ON public.archive_resources (archive_batch_id, archive_folder_id);

CREATE INDEX IF NOT EXISTS idx_archive_resources_source
  ON public.archive_resources (source_resource_id);

DROP TRIGGER IF EXISTS trg_archive_batches_updated_at ON public.archive_batches;
CREATE TRIGGER trg_archive_batches_updated_at
  BEFORE UPDATE ON public.archive_batches
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ─── 7. Snapshot helper functions ────────────────────────────────

CREATE OR REPLACE FUNCTION public.snapshot_resource_folder(
  p_source_folder_id UUID,
  p_batch_id UUID
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  src public.resource_folders%ROWTYPE;
  existing_id UUID;
  parent_snapshot UUID;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  IF p_source_folder_id IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT * INTO src
  FROM public.resource_folders
  WHERE id = p_source_folder_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Source folder not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT id INTO existing_id
  FROM public.archive_folders
  WHERE archive_batch_id = p_batch_id
    AND source_folder_id = p_source_folder_id;

  IF src.parent_folder_id IS NOT NULL THEN
    parent_snapshot := public.snapshot_resource_folder(src.parent_folder_id, p_batch_id);
  END IF;

  IF existing_id IS NOT NULL THEN
    UPDATE public.archive_folders
    SET parent_archive_folder_id = parent_snapshot
    WHERE id = existing_id;
    RETURN existing_id;
  END IF;

  INSERT INTO public.archive_folders (
    archive_batch_id,
    source_folder_id,
    parent_archive_folder_id,
    name,
    category_id,
    academic_year_id,
    semester_id,
    is_system_folder,
    system_key
  )
  VALUES (
    p_batch_id,
    src.id,
    parent_snapshot,
    src.name,
    src.category_id,
    src.academic_year_id,
    src.semester_id,
    src.is_system_folder,
    src.system_key
  )
  RETURNING id INTO existing_id;

  RETURN existing_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_resource_to_batch(
  p_resource_id UUID,
  p_batch_id UUID
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.resources%ROWTYPE;
  batch_row public.archive_batches%ROWTYPE;
  archive_folder UUID;
  archive_resource_id UUID;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO batch_row FROM public.archive_batches WHERE id = p_batch_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002';
  END IF;

  SELECT * INTO r FROM public.resources WHERE id = p_resource_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resource not found.' USING ERRCODE = 'P0002';
  END IF;
  IF NOT r.is_active THEN
    RAISE EXCEPTION 'Inactive resources cannot be archived.' USING ERRCODE = '23514';
  END IF;
  IF r.is_archive THEN
    RAISE EXCEPTION 'Resource is already archived.' USING ERRCODE = '23514';
  END IF;

  archive_folder := public.snapshot_resource_folder(r.folder_id, p_batch_id);

  -- Lab is a fixed three-section system hierarchy. Whenever a Lab resource
  -- enters a batch, capture all three section roots so the historical Batch
  -- presents the same fixed Lab structure even when one section is empty.
  IF EXISTS (SELECT 1 FROM public.categories c WHERE c.id = r.category_id AND c.slug = 'lab') THEN
    PERFORM public.snapshot_resource_folder(f.id, p_batch_id)
    FROM public.resource_folders f
    WHERE f.category_id = r.category_id
      AND f.is_system_folder = TRUE
      AND f.system_key IN ('lab_reports', 'quiz_notes', 'lab_quiz_questions');
  END IF;

  INSERT INTO public.archive_resources (
    archive_batch_id,
    archive_folder_id,
    source_resource_id,
    title,
    description,
    file_name,
    file_type,
    file_size,
    storage_path,
    external_url,
    category_id,
    subject_id,
    uploaded_by,
    upload_date
  )
  VALUES (
    p_batch_id,
    archive_folder,
    r.id,
    r.title,
    r.description,
    r.file_name,
    r.file_type,
    r.file_size,
    r.storage_path,
    r.external_url,
    r.category_id,
    r.subject_id,
    r.uploaded_by,
    r.upload_date
  )
  ON CONFLICT (archive_batch_id, source_resource_id) WHERE source_resource_id IS NOT NULL
  DO UPDATE SET
    archive_folder_id = EXCLUDED.archive_folder_id,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    file_name = EXCLUDED.file_name,
    file_type = EXCLUDED.file_type,
    file_size = EXCLUDED.file_size,
    storage_path = EXCLUDED.storage_path,
    external_url = EXCLUDED.external_url,
    category_id = EXCLUDED.category_id,
    subject_id = EXCLUDED.subject_id,
    uploaded_by = EXCLUDED.uploaded_by,
    upload_date = EXCLUDED.upload_date;

  SELECT id INTO archive_resource_id
  FROM public.archive_resources
  WHERE archive_batch_id = p_batch_id
    AND source_resource_id = r.id;

  UPDATE public.resources
  SET is_archive = TRUE,
      archive_year = NULL,
      folder_id = NULL
  WHERE id = r.id;

  RETURN json_build_object(
    'resource_id', r.id,
    'archive_batch_id', p_batch_id,
    'archive_resource_id', archive_resource_id
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.archive_semester_to_batch(
  p_semester_id UUID,
  p_batch_id UUID
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  batch_exists BOOLEAN;
  archived_count INTEGER := 0;
  r RECORD;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  SELECT EXISTS(SELECT 1 FROM public.archive_batches WHERE id = p_batch_id)
  INTO batch_exists;
  IF NOT batch_exists THEN
    RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS(SELECT 1 FROM public.semesters WHERE id = p_semester_id) THEN
    RAISE EXCEPTION 'Semester not found.' USING ERRCODE = 'P0002';
  END IF;

  -- Snapshot the complete folder structure for the semester first, including
  -- empty custom folders. The helper recursively captures Lab system parents
  -- such as Lab Reports when the selected semester belongs under them.
  FOR r IN
    SELECT f.id
    FROM public.resource_folders f
    WHERE f.semester_id = p_semester_id
    ORDER BY f.parent_folder_id NULLS FIRST, f.name
  LOOP
    PERFORM public.snapshot_resource_folder(r.id, p_batch_id);
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.resource_folders f
    JOIN public.categories c ON c.id = f.category_id
    WHERE f.semester_id = p_semester_id
      AND c.slug = 'lab'
  ) THEN
    PERFORM public.snapshot_resource_folder(f.id, p_batch_id)
    FROM public.resource_folders f
    JOIN public.categories c ON c.id = f.category_id
    WHERE c.slug = 'lab'
      AND f.is_system_folder = TRUE
      AND f.system_key IN ('lab_reports', 'quiz_notes', 'lab_quiz_questions');
  END IF;

  FOR r IN
    SELECT r.*
    FROM public.resources r
    JOIN public.resource_folders f ON f.id = r.folder_id
    WHERE f.semester_id = p_semester_id
      AND r.is_active = TRUE
      AND r.is_archive = FALSE
    ORDER BY r.upload_date, r.id
  LOOP
    PERFORM public.archive_resource_to_batch(r.id, p_batch_id);
    archived_count := archived_count + 1;
  END LOOP;

  RETURN json_build_object(
    'semester_id', p_semester_id,
    'archive_batch_id', p_batch_id,
    'archived_count', archived_count,
    'nothing_deleted', TRUE
  );
END;
$$;

-- Restore from a historical snapshot. The target folder hierarchy is reused when
-- it still exists; otherwise the archived folder snapshot is materialized as
-- ordinary active folders so restore never depends on the old live folder row.
CREATE OR REPLACE FUNCTION public.restore_resource_from_archive(
  p_resource_id UUID,
  p_batch_id UUID
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ar public.archive_resources%ROWTYPE;
  current_parent UUID := NULL;
  current_folder UUID := NULL;
  node RECORD;
  existing_folder UUID;
  restored_subject UUID;
BEGIN
  IF NOT is_admin() THEN
    RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO ar
  FROM public.archive_resources
  WHERE source_resource_id = p_resource_id
    AND archive_batch_id = p_batch_id
  ORDER BY archived_at DESC
  LIMIT 1;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Archive snapshot for this resource was not found in the selected batch.' USING ERRCODE = 'P0002';
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM public.resources
    WHERE id = p_resource_id
      AND is_active = TRUE
  ) THEN
    RAISE EXCEPTION 'The archived resource record is no longer available for restore.' USING ERRCODE = 'P0002';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.resources
    WHERE id = p_resource_id
      AND is_archive = FALSE
  ) THEN
    RAISE EXCEPTION 'Resource is already active.' USING ERRCODE = '23514';
  END IF;

  FOR node IN
    WITH RECURSIVE chain AS (
      SELECT af.id, af.parent_archive_folder_id, af.name, af.category_id,
             af.academic_year_id, af.semester_id, af.is_system_folder, af.system_key, 0 AS depth
      FROM public.archive_folders af
      WHERE af.id = ar.archive_folder_id

      UNION ALL

      SELECT parent.id, parent.parent_archive_folder_id, parent.name, parent.category_id,
             parent.academic_year_id, parent.semester_id, parent.is_system_folder, parent.system_key,
             chain.depth + 1
      FROM public.archive_folders parent
      JOIN chain ON parent.id = chain.parent_archive_folder_id
    )
    SELECT * FROM chain ORDER BY depth DESC
  LOOP
    IF node.is_system_folder THEN
      SELECT id INTO existing_folder
      FROM public.resource_folders
      WHERE category_id = node.category_id
        AND is_system_folder = TRUE
        AND system_key = node.system_key
      LIMIT 1;

      IF existing_folder IS NULL THEN
        INSERT INTO public.resource_folders (name, category_id, is_system_folder, system_key)
        VALUES (node.name, node.category_id, TRUE, node.system_key)
        RETURNING id INTO existing_folder;
      END IF;
    ELSE
      SELECT id INTO existing_folder
      FROM public.resource_folders
      WHERE category_id = node.category_id
        AND academic_year_id IS NOT DISTINCT FROM node.academic_year_id
        AND semester_id IS NOT DISTINCT FROM node.semester_id
        AND parent_folder_id IS NOT DISTINCT FROM current_parent
        AND lower(name) = lower(node.name)
        AND is_system_folder = FALSE
      LIMIT 1;

      IF existing_folder IS NULL THEN
        INSERT INTO public.resource_folders (
          name, parent_folder_id, category_id, academic_year_id, semester_id,
          is_system_folder, system_key, created_by
        )
        VALUES (
          node.name, current_parent, node.category_id, node.academic_year_id, node.semester_id,
          FALSE, NULL, auth.uid()
        )
        RETURNING id INTO existing_folder;
      END IF;
    END IF;

    current_parent := existing_folder;
    current_folder := existing_folder;
  END LOOP;

  SELECT s.id INTO restored_subject
  FROM public.subjects s
  WHERE s.id = ar.subject_id
    AND s.semester_id = ar.semester_id
  LIMIT 1;

  UPDATE public.resources
  SET is_archive = FALSE,
      archive_year = NULL,
      folder_id = current_folder,
      subject_id = restored_subject
  WHERE id = p_resource_id;

  RETURN json_build_object(
    'resource_id', p_resource_id,
    'archive_batch_id', p_batch_id,
    'folder_id', current_folder,
    'restored', TRUE
  );
END;
$$;

REVOKE ALL ON FUNCTION public.snapshot_resource_folder(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.archive_resource_to_batch(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.archive_semester_to_batch(UUID, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.restore_resource_from_archive(UUID, UUID) FROM PUBLIC;

GRANT EXECUTE ON FUNCTION public.snapshot_resource_folder(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_resource_to_batch(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.archive_semester_to_batch(UUID, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.restore_resource_from_archive(UUID, UUID) TO authenticated;

-- ─── 8. Import legacy archived resources into batch snapshots ─────
-- Old archive_year values are mapped to the requested visual form:
--   archive_year 2025 -> Batch 25
--
-- This keeps historical data reachable without copying any Storage
-- object.

INSERT INTO public.archive_batches (name, batch_number, created_at, updated_at)
SELECT DISTINCT
  'Batch ' || right(archive_year::TEXT, 2),
  NULLIF((archive_year % 100), 0)::smallint,
  min(upload_date),
  now()
FROM public.resources
WHERE is_archive = TRUE
  AND archive_year IS NOT NULL
GROUP BY archive_year
ON CONFLICT (name) DO NOTHING;

-- Snapshot every folder in the ancestor chain of a legacy archived resource.
WITH RECURSIVE folder_chain AS (
  SELECT DISTINCT
    f.id,
    f.parent_folder_id,
    f.name,
    f.category_id,
    f.academic_year_id,
    f.semester_id,
    f.is_system_folder,
    f.system_key,
    r.archive_year
  FROM public.resources r
  JOIN public.resource_folders f ON f.id = r.folder_id
  WHERE r.is_archive = TRUE

  UNION ALL

  SELECT
    parent.id,
    parent.parent_folder_id,
    parent.name,
    parent.category_id,
    parent.academic_year_id,
    parent.semester_id,
    parent.is_system_folder,
    parent.system_key,
    folder_chain.archive_year
  FROM public.resource_folders parent
  JOIN folder_chain ON parent.id = folder_chain.parent_folder_id
)
INSERT INTO public.archive_folders (
  archive_batch_id,
  source_folder_id,
  parent_archive_folder_id,
  name,
  category_id,
  academic_year_id,
  semester_id,
  is_system_folder,
  system_key
)
SELECT DISTINCT
  ab.id,
  fc.id,
  NULL::uuid,
  fc.name,
  fc.category_id,
  fc.academic_year_id,
  fc.semester_id,
  fc.is_system_folder,
  fc.system_key
FROM folder_chain fc
JOIN public.archive_batches ab
  ON ab.name = 'Batch ' || right(fc.archive_year::TEXT, 2)
ON CONFLICT DO NOTHING;

UPDATE public.archive_folders af
SET parent_archive_folder_id = parent_af.id
FROM public.resource_folders source
LEFT JOIN public.archive_folders parent_af
  ON parent_af.source_folder_id = source.parent_folder_id
WHERE af.source_folder_id = source.id
  AND source.parent_folder_id IS NOT NULL
  AND parent_af.archive_batch_id = af.archive_batch_id;

INSERT INTO public.archive_resources (
  archive_batch_id,
  archive_folder_id,
  source_resource_id,
  title,
  description,
  file_name,
  file_type,
  file_size,
  storage_path,
  external_url,
  category_id,
  subject_id,
  uploaded_by,
  upload_date,
  archived_at
)
SELECT
  ab.id,
  af.id,
  r.id,
  r.title,
  r.description,
  r.file_name,
  r.file_type,
  r.file_size,
  r.storage_path,
  r.external_url,
  r.category_id,
  r.subject_id,
  r.uploaded_by,
  r.upload_date,
  COALESCE(r.updated_at, r.upload_date, now())
FROM public.resources r
JOIN public.archive_batches ab
  ON ab.name = 'Batch ' || right(r.archive_year::TEXT, 2)
JOIN public.archive_folders af
  ON af.archive_batch_id = ab.id
 AND af.source_folder_id = r.folder_id
WHERE r.is_archive = TRUE
ON CONFLICT (archive_batch_id, source_resource_id) WHERE source_resource_id IS NOT NULL DO NOTHING;

-- Legacy archived rows no longer need an active folder relationship. Their
-- historical organization has now been copied into the batch snapshot.
UPDATE public.resources
SET folder_id = NULL
WHERE is_archive = TRUE;

-- ─── 9. Rebuild the resource context view ────────────────────────
-- The resource's academic context now comes from its folder. Subject
-- remains an optional metadata join.

DROP VIEW IF EXISTS public.resources_with_context;

CREATE OR REPLACE VIEW public.resources_with_context
WITH (security_invoker = on) AS
SELECT
  r.id,
  r.title,
  r.description,
  r.file_name,
  r.file_type,
  r.file_size,
  r.storage_path,
  r.uploaded_by,
  r.upload_date,
  r.updated_at,
  r.is_archive,
  r.archive_year,
  r.is_active,
  r.external_url,

  c.id          AS category_id,
  c.name        AS category_name,
  c.slug        AS category_slug,

  r.folder_id,
  f.name        AS folder_name,
  f.parent_folder_id AS folder_parent_id,
  f.is_system_folder AS folder_is_system_folder,
  f.system_key AS folder_system_key,

  s.id          AS subject_id,
  s.name        AS subject_name,
  s.subject_code,

  sem.id        AS semester_id,
  sem.label     AS semester_label,
  sem.semester_number,
  sem.semester_type,

  ay.id         AS academic_year_id,
  ay.label      AS academic_year_label,
  ay.year_number AS academic_year_number

FROM public.resources r
JOIN public.categories c ON c.id = r.category_id
LEFT JOIN public.resource_folders f ON f.id = r.folder_id
LEFT JOIN public.subjects s ON s.id = r.subject_id
LEFT JOIN public.semesters sem ON sem.id = f.semester_id
LEFT JOIN public.academic_years ay ON ay.id = f.academic_year_id;

COMMENT ON VIEW public.resources_with_context IS
  'Read-only resource context view. Active Vault location is folder-driven; subject is optional metadata. Archived resource rows may have a null live folder because their historical location is preserved in archive snapshots.';

-- ─── 10. Replace stats RPCs with folder-aware versions ───────────

CREATE OR REPLACE FUNCTION public.get_vault_stats()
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
    'archives',        (SELECT count(*) FROM archive_resources),
    'by_category', (
      SELECT coalesce(json_agg(row_to_json(t)), '[]'::json)
      FROM (
        SELECT
          c.slug,
          c.name,
          count(r.id) FILTER (WHERE r.is_active = TRUE AND r.is_archive = FALSE) AS resource_count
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

CREATE OR REPLACE FUNCTION public.get_public_resource_counts()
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
        LEFT JOIN resource_folders f ON f.semester_id = sem.id
        LEFT JOIN resources r ON r.folder_id = f.id
        GROUP BY sem.id, sem.semester_number, sem.label
        ORDER BY sem.semester_number
      ) t
    )
  )
$$;

-- ─── 11. Row Level Security ──────────────────────────────────────

ALTER TABLE public.resource_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archive_batches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archive_folders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.archive_resources ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "resource_folders_select_members" ON public.resource_folders;
CREATE POLICY "resource_folders_select_members"
  ON public.resource_folders FOR SELECT
  USING (is_claimed_student() OR is_admin());

DROP POLICY IF EXISTS "resource_folders_insert_admin" ON public.resource_folders;
CREATE POLICY "resource_folders_insert_admin"
  ON public.resource_folders FOR INSERT
  WITH CHECK (is_admin() AND NOT is_system_folder);

DROP POLICY IF EXISTS "resource_folders_update_admin" ON public.resource_folders;
CREATE POLICY "resource_folders_update_admin"
  ON public.resource_folders FOR UPDATE
  USING (is_admin() AND NOT is_system_folder)
  WITH CHECK (is_admin() AND NOT is_system_folder);

DROP POLICY IF EXISTS "resource_folders_delete_admin" ON public.resource_folders;
CREATE POLICY "resource_folders_delete_admin"
  ON public.resource_folders FOR DELETE
  USING (is_admin() AND NOT is_system_folder);

DROP POLICY IF EXISTS "archive_batches_select_members" ON public.archive_batches;
CREATE POLICY "archive_batches_select_members"
  ON public.archive_batches FOR SELECT
  USING (is_claimed_student() OR is_admin());

DROP POLICY IF EXISTS "archive_batches_insert_admin" ON public.archive_batches;
CREATE POLICY "archive_batches_insert_admin"
  ON public.archive_batches FOR INSERT
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "archive_batches_update_admin" ON public.archive_batches;
CREATE POLICY "archive_batches_update_admin"
  ON public.archive_batches FOR UPDATE
  USING (is_admin())
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "archive_batches_delete_admin" ON public.archive_batches;
CREATE POLICY "archive_batches_delete_admin"
  ON public.archive_batches FOR DELETE
  USING (is_admin());

DROP POLICY IF EXISTS "archive_folders_select_members" ON public.archive_folders;
CREATE POLICY "archive_folders_select_members"
  ON public.archive_folders FOR SELECT
  USING (is_claimed_student() OR is_admin());

DROP POLICY IF EXISTS "archive_folders_write_admin" ON public.archive_folders;
CREATE POLICY "archive_folders_write_admin"
  ON public.archive_folders FOR ALL
  USING (is_admin())
  WITH CHECK (is_admin());

DROP POLICY IF EXISTS "archive_resources_select_members" ON public.archive_resources;
CREATE POLICY "archive_resources_select_members"
  ON public.archive_resources FOR SELECT
  USING (is_claimed_student() OR is_admin());

DROP POLICY IF EXISTS "archive_resources_write_admin" ON public.archive_resources;
CREATE POLICY "archive_resources_write_admin"
  ON public.archive_resources FOR ALL
  USING (is_admin())
  WITH CHECK (is_admin());

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    -- Folder/archive browsing is members-only, matching academic resources.
    REVOKE SELECT ON TABLE resource_folders, archive_batches, archive_folders, archive_resources FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE resource_folders TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE archive_batches TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE archive_folders TO authenticated;
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE archive_resources TO authenticated;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role') THEN
    GRANT ALL ON TABLE resource_folders, archive_batches, archive_folders, archive_resources TO service_role;
  END IF;
END
$$;

COMMENT ON TABLE public.resource_folders IS
  'Application-level Vault folders. Physical Supabase Storage paths are intentionally independent of this hierarchy.';
COMMENT ON TABLE public.archive_batches IS
  'Named historical Archive destinations such as Batch 25. A batch is a logical snapshot container; it never copies Storage files.';
COMMENT ON TABLE public.archive_folders IS
  'Historical folder snapshots for an archive batch.';
COMMENT ON TABLE public.archive_resources IS
  'Historical resource snapshots for an archive batch. source_resource_id points to the live row when it still exists; storage_path is reused, never duplicated.';

COMMIT;

-- =============================================================
-- End of migration 026_vault_folder_archive_architecture.sql
-- =============================================================

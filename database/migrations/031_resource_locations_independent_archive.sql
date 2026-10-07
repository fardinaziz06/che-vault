-- ChE Vault — Migration 031
-- Optional active folders + independent Archive destinations
--
-- This migration keeps the existing UI/data model intact where possible, but
-- removes two constraints that no longer match the final Vault specification:
--   1) an active resource no longer needs a custom folder;
--   2) Archive is an independent logical destination, while the canonical
--      resource row remains the single owner of the Storage object.
--
-- Existing archive snapshot rows are reconciled into canonical archived
-- resources before the archive foreign key is tightened. No Storage object is
-- copied or moved by this migration.

BEGIN;

-- 1. Persist active location context even when folder_id is NULL.
ALTER TABLE public.resources
  ADD COLUMN IF NOT EXISTS academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS semester_id UUID REFERENCES public.semesters(id) ON DELETE RESTRICT,
  ADD COLUMN IF NOT EXISTS lab_section_id UUID REFERENCES public.resource_folders(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS idx_resources_academic_year_id ON public.resources(academic_year_id);
CREATE INDEX IF NOT EXISTS idx_resources_semester_id ON public.resources(semester_id);
CREATE INDEX IF NOT EXISTS idx_resources_lab_section_id ON public.resources(lab_section_id);

-- Backfill explicit context from the current folder first, then subject metadata.
WITH RECURSIVE folder_chain AS (
  SELECT f.id, f.parent_folder_id, f.academic_year_id, f.semester_id,
         f.is_system_folder, 0 AS depth, ARRAY[f.id]::uuid[] AS path
  FROM public.resource_folders f
  WHERE f.id IN (SELECT folder_id FROM public.resources WHERE folder_id IS NOT NULL)
  UNION ALL
  SELECT p.id, p.parent_folder_id, p.academic_year_id, p.semester_id,
         p.is_system_folder, fc.depth + 1, fc.path || p.id
  FROM folder_chain fc
  JOIN public.resource_folders p ON p.id = fc.parent_folder_id
  WHERE fc.depth < 100 AND NOT (p.id = ANY(fc.path))
), resolved AS (
  SELECT r.id AS resource_id,
    (array_agg(fc.academic_year_id ORDER BY fc.depth) FILTER (WHERE fc.academic_year_id IS NOT NULL))[1] AS academic_year_id,
    (array_agg(fc.semester_id ORDER BY fc.depth) FILTER (WHERE fc.semester_id IS NOT NULL))[1] AS semester_id,
    (array_agg(fc.id ORDER BY fc.depth) FILTER (WHERE fc.is_system_folder IS TRUE))[1] AS lab_section_id
  FROM public.resources r
  JOIN folder_chain fc ON fc.id = r.folder_id
  GROUP BY r.id
)
UPDATE public.resources r
SET academic_year_id = COALESCE(r.academic_year_id, x.academic_year_id),
    semester_id = COALESCE(r.semester_id, x.semester_id),
    lab_section_id = COALESCE(r.lab_section_id, x.lab_section_id)
FROM resolved x
WHERE x.resource_id = r.id;

UPDATE public.resources r
SET semester_id = COALESCE(r.semester_id, s.semester_id),
    academic_year_id = COALESCE(r.academic_year_id, sem.academic_year_id)
FROM public.subjects s
JOIN public.semesters sem ON sem.id = s.semester_id
WHERE s.id = r.subject_id
  AND (r.semester_id IS NULL OR r.academic_year_id IS NULL);

-- 2. Active resources: folder is optional, year/semester are authoritative.
CREATE OR REPLACE FUNCTION public.validate_resource_location()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  folder_row public.resource_folders%ROWTYPE;
  subject_semester UUID;
  folder_lab_section UUID;
BEGIN
  IF NEW.is_archive = TRUE THEN
    IF NEW.folder_id IS NOT NULL THEN
      RAISE EXCEPTION 'Archived resources cannot use an active Vault folder.' USING ERRCODE = '23514';
    END IF;
    IF NEW.semester_id IS NULL OR NEW.academic_year_id IS NULL THEN
      RAISE EXCEPTION 'Archived resources require academic year and semester context.' USING ERRCODE = '23514';
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.academic_year_id IS NULL OR NEW.semester_id IS NULL THEN
    RAISE EXCEPTION 'Active resources require academic year and semester context.' USING ERRCODE = '23514';
  END IF;

  IF NEW.folder_id IS NULL THEN
    IF NEW.lab_section_id IS NOT NULL THEN
      SELECT f.id INTO folder_lab_section
      FROM public.resource_folders f
      JOIN public.categories c ON c.id = f.category_id
      WHERE f.id = NEW.lab_section_id AND f.is_system_folder = TRUE AND c.slug = 'lab';
      IF folder_lab_section IS NULL THEN
        RAISE EXCEPTION 'Lab section does not exist.' USING ERRCODE = '23503';
      END IF;
    END IF;
    RETURN NEW;
  END IF;

  SELECT * INTO folder_row FROM public.resource_folders WHERE id = NEW.folder_id;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Resource folder does not exist.' USING ERRCODE = '23503';
  END IF;
  IF folder_row.is_system_folder THEN
    RAISE EXCEPTION 'Resources cannot be attached directly to a system Lab section.' USING ERRCODE = '23514';
  END IF;
  IF folder_row.category_id <> NEW.category_id THEN
    RAISE EXCEPTION 'Resource category and folder category must match.' USING ERRCODE = '23514';
  END IF;
  IF folder_row.academic_year_id <> NEW.academic_year_id OR folder_row.semester_id <> NEW.semester_id THEN
    RAISE EXCEPTION 'Resource academic context and folder context must match.' USING ERRCODE = '23514';
  END IF;

  IF folder_row.category_id IN (SELECT id FROM public.categories WHERE slug = 'lab') THEN
    WITH RECURSIVE ancestry AS (
      SELECT id, parent_folder_id, is_system_folder FROM public.resource_folders WHERE id = NEW.folder_id
      UNION ALL
      SELECT p.id, p.parent_folder_id, p.is_system_folder
      FROM ancestry a JOIN public.resource_folders p ON p.id = a.parent_folder_id
    )
    SELECT id INTO folder_lab_section FROM ancestry WHERE is_system_folder IS TRUE LIMIT 1;
    IF NEW.lab_section_id IS DISTINCT FROM folder_lab_section THEN
      RAISE EXCEPTION 'Lab resource must belong to its Lab section context.' USING ERRCODE = '23514';
    END IF;
  ELSIF NEW.lab_section_id IS NOT NULL THEN
    RAISE EXCEPTION 'Non-Lab resources cannot have a Lab section.' USING ERRCODE = '23514';
  END IF;

  IF NEW.subject_id IS NOT NULL THEN
    SELECT semester_id INTO subject_semester FROM public.subjects WHERE id = NEW.subject_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Resource subject does not exist.' USING ERRCODE = '23503';
    END IF;
    IF subject_semester <> NEW.semester_id THEN
      RAISE EXCEPTION 'Resource subject and semester must match.' USING ERRCODE = '23514';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_resources_validate_location ON public.resources;
CREATE TRIGGER trg_resources_validate_location
  BEFORE INSERT OR UPDATE OF folder_id, category_id, subject_id, is_archive, academic_year_id, semester_id, lab_section_id
  ON public.resources
  FOR EACH ROW EXECUTE FUNCTION public.validate_resource_location();

-- 3. Archive folders are independent destinations. A snapshot may still retain
-- source_folder_id for historical audit, but new folders do not require one.
ALTER TABLE public.archive_folders
  ALTER COLUMN source_folder_id DROP NOT NULL;

ALTER TABLE public.archive_resources
  ALTER COLUMN archive_folder_id DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS uq_archive_folders_system_key
  ON public.archive_folders (archive_batch_id, category_id, system_key)
  WHERE is_system_folder = TRUE AND system_key IS NOT NULL;

-- Ensure every existing batch has the three fixed Lab sections.
INSERT INTO public.archive_folders (archive_batch_id, source_folder_id, parent_archive_folder_id, name, category_id, academic_year_id, semester_id, is_system_folder, system_key)
SELECT ab.id, NULL, NULL, x.name, c.id, NULL, NULL, TRUE, x.system_key
FROM public.archive_batches ab
CROSS JOIN (VALUES
  ('Lab Reports', 'lab_reports'),
  ('Quiz Notes', 'quiz_notes'),
  ('Lab & Quiz Questions', 'lab_quiz_questions')
) AS x(name, system_key)
JOIN public.categories c ON c.slug = 'lab'
WHERE NOT EXISTS (
  SELECT 1 FROM public.archive_folders af
  WHERE af.archive_batch_id = ab.id AND af.category_id = c.id AND af.is_system_folder = TRUE AND af.system_key = x.system_key
);

-- 4. Reconcile legacy archive rows that have no canonical source resource.
-- Create a canonical archived resource for each such row, preserving its file
-- metadata and historical context, then link the archive row to it.
DO $$
DECLARE
  ar RECORD;
  new_resource UUID;
  resolved_category UUID;
  resolved_year UUID;
  resolved_semester UUID;
  resolved_lab UUID;
BEGIN
  FOR ar IN
    SELECT * FROM public.archive_resources WHERE source_resource_id IS NULL
  LOOP
    SELECT
      COALESCE(ar.category_id, af.category_id),
      COALESCE(ar.academic_year_id, af.academic_year_id),
      COALESCE(ar.semester_id, af.semester_id)
    INTO resolved_category, resolved_year, resolved_semester
    FROM public.archive_folders af
    WHERE af.id = ar.archive_folder_id;

    -- resources.lab_section_id always references the LIVE resource_folders
    -- table. Legacy archive rows may instead carry either the old live Lab
    -- system-folder UUID or an Archive system-folder UUID. Normalize both to
    -- the matching live system section before creating the canonical resource.
    SELECT rf.id
    INTO resolved_lab
    FROM public.resource_folders rf
    JOIN public.categories c ON c.id = rf.category_id
    WHERE rf.id = ar.lab_section_id
      AND rf.is_system_folder = TRUE
      AND c.slug = 'lab'
    LIMIT 1;

    IF resolved_lab IS NULL THEN
      WITH RECURSIVE ancestry AS (
        SELECT id, parent_archive_folder_id, is_system_folder, system_key
        FROM public.archive_folders
        WHERE id = ar.archive_folder_id
        UNION ALL
        SELECT parent.id, parent.parent_archive_folder_id, parent.is_system_folder, parent.system_key
        FROM ancestry a
        JOIN public.archive_folders parent ON parent.id = a.parent_archive_folder_id
        WHERE parent.archive_batch_id = ar.archive_batch_id
      )
      SELECT rf.id
      INTO resolved_lab
      FROM ancestry a
      JOIN public.resource_folders rf
        ON rf.is_system_folder = TRUE
       AND rf.system_key = a.system_key
      JOIN public.categories c ON c.id = rf.category_id
      WHERE a.is_system_folder = TRUE
        AND a.system_key IS NOT NULL
        AND c.slug = 'lab'
      LIMIT 1;
    END IF;

    IF resolved_lab IS NULL AND ar.lab_section_id IS NOT NULL THEN
      -- Last compatibility path: an older archive row may have stored a live
      -- custom Lab folder. Walk its active ancestry to find the fixed system
      -- section instead of inserting the custom folder as lab_section_id.
      WITH RECURSIVE ancestry AS (
        SELECT id, parent_folder_id, is_system_folder
        FROM public.resource_folders
        WHERE id = ar.lab_section_id
        UNION ALL
        SELECT parent.id, parent.parent_folder_id, parent.is_system_folder
        FROM ancestry a
        JOIN public.resource_folders parent ON parent.id = a.parent_folder_id
      )
      SELECT id
      INTO resolved_lab
      FROM ancestry
      WHERE is_system_folder = TRUE
      LIMIT 1;
    END IF;

    IF resolved_year IS NULL OR resolved_semester IS NULL THEN
      SELECT s.semester_id, sem.academic_year_id
      INTO resolved_semester, resolved_year
      FROM public.subjects s
      JOIN public.semesters sem ON sem.id = s.semester_id
      WHERE s.id = ar.subject_id;
    END IF;

    IF resolved_category IS NULL OR resolved_year IS NULL OR resolved_semester IS NULL THEN
      RAISE EXCEPTION 'Cannot reconcile legacy archive resource %: missing category/year/semester context.', ar.id USING ERRCODE = '23514';
    END IF;

    INSERT INTO public.resources (
      title, description, file_name, file_type, file_size, storage_path,
      uploaded_by, upload_date, is_archive, archive_year, is_active,
      category_id, subject_id, academic_year_id, semester_id, lab_section_id,
      folder_id, external_url
    ) VALUES (
      ar.title, ar.description, ar.file_name, ar.file_type, ar.file_size, ar.storage_path,
      ar.uploaded_by, COALESCE(ar.upload_date, now()), TRUE, NULL, TRUE,
      resolved_category, ar.subject_id, resolved_year, resolved_semester, resolved_lab,
      NULL, ar.external_url
    ) RETURNING id INTO new_resource;

    UPDATE public.archive_resources
    SET source_resource_id = new_resource
    WHERE id = ar.id;
  END LOOP;
END $$;

-- Every archive entry now represents one canonical resource.
ALTER TABLE public.archive_resources
  ALTER COLUMN source_resource_id SET NOT NULL;

ALTER TABLE public.archive_resources
  DROP CONSTRAINT IF EXISTS archive_resources_source_resource_id_fkey;
ALTER TABLE public.archive_resources
  ADD CONSTRAINT archive_resources_source_resource_id_fkey
  FOREIGN KEY (source_resource_id) REFERENCES public.resources(id) ON DELETE CASCADE;

-- Archive lab_section_id used to point at live resource_folders. The independent
-- Archive model points it at the batch-specific archived Lab system folder.
ALTER TABLE public.archive_resources DROP CONSTRAINT IF EXISTS archive_resources_lab_section_id_fkey;
UPDATE public.archive_resources ar
SET lab_section_id = af.id
FROM public.resource_folders sf, public.archive_folders af
WHERE sf.id = ar.lab_section_id
  AND sf.is_system_folder = TRUE
  AND sf.system_key IS NOT NULL
  AND af.archive_batch_id = ar.archive_batch_id
  AND af.is_system_folder = TRUE
  AND af.system_key = sf.system_key;
ALTER TABLE public.archive_resources
  ADD CONSTRAINT archive_resources_lab_section_id_fkey
  FOREIGN KEY (lab_section_id) REFERENCES public.archive_folders(id) ON DELETE SET NULL;

-- 5. Store the active location needed for a future restore. NULL means the
-- resource was uploaded directly into Archive and needs an explicit restore
-- destination chosen by an administrator.
ALTER TABLE public.archive_resources
  ADD COLUMN IF NOT EXISTS restore_academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS restore_semester_id UUID REFERENCES public.semesters(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS restore_folder_id UUID REFERENCES public.resource_folders(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS restore_lab_section_id UUID REFERENCES public.resource_folders(id) ON DELETE SET NULL;

UPDATE public.archive_resources ar
SET restore_academic_year_id = COALESCE(ar.restore_academic_year_id, r.academic_year_id),
    restore_semester_id = COALESCE(ar.restore_semester_id, r.semester_id),
    restore_folder_id = COALESCE(ar.restore_folder_id, r.folder_id),
    restore_lab_section_id = COALESCE(ar.restore_lab_section_id, r.lab_section_id)
FROM public.resources r
WHERE r.id = ar.source_resource_id
  AND (ar.restore_academic_year_id IS NULL OR ar.restore_semester_id IS NULL);

-- 6. Independent archive folder creation helper.
CREATE OR REPLACE FUNCTION public.create_archive_folder(
  p_batch_id UUID,
  p_name TEXT,
  p_category_id UUID,
  p_academic_year_id UUID,
  p_semester_id UUID,
  p_parent_archive_folder_id UUID DEFAULT NULL,
  p_lab_section_id UUID DEFAULT NULL
)
RETURNS public.archive_folders
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  result public.archive_folders%ROWTYPE;
  category_slug TEXT;
  parent_row public.archive_folders%ROWTYPE;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM archive_batches WHERE id = p_batch_id) THEN RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002'; END IF;
  IF trim(COALESCE(p_name, '')) = '' THEN RAISE EXCEPTION 'Folder name is required.' USING ERRCODE = '23514'; END IF;
  SELECT slug INTO category_slug FROM categories WHERE id = p_category_id;
  IF category_slug IS NULL THEN RAISE EXCEPTION 'Category not found.' USING ERRCODE = 'P0002'; END IF;

  IF p_parent_archive_folder_id IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM archive_folders
    WHERE id = p_parent_archive_folder_id AND archive_batch_id = p_batch_id
  ) THEN
    RAISE EXCEPTION 'Parent archive folder does not belong to this batch.' USING ERRCODE = '23503';
  END IF;

  IF p_parent_archive_folder_id IS NOT NULL THEN
    SELECT * INTO parent_row FROM archive_folders WHERE id = p_parent_archive_folder_id;
    IF NOT parent_row.is_system_folder AND (
      parent_row.category_id IS DISTINCT FROM p_category_id
      OR parent_row.academic_year_id IS DISTINCT FROM p_academic_year_id
      OR parent_row.semester_id IS DISTINCT FROM p_semester_id
    ) THEN
      RAISE EXCEPTION 'Archive folder context must match its parent folder.' USING ERRCODE = '23514';
    END IF;
    IF parent_row.is_system_folder AND (
      category_slug <> 'lab' OR parent_row.category_id IS DISTINCT FROM p_category_id
    ) THEN
      RAISE EXCEPTION 'Only Lab custom folders may be placed under a Lab system section.' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO archive_folders (
    archive_batch_id, source_folder_id, parent_archive_folder_id, name,
    category_id, academic_year_id, semester_id, is_system_folder, system_key
  ) VALUES (
    p_batch_id, NULL, p_parent_archive_folder_id, trim(p_name),
    p_category_id, p_academic_year_id, p_semester_id,
    FALSE, NULL
  ) RETURNING * INTO result;

  RETURN result;
END;
$$;

-- 7. Independent archive placement for a canonical resource. Remove the old
-- two-argument overload so legacy callers cannot silently invoke the snapshot RPC.
DROP FUNCTION IF EXISTS public.archive_resource_to_batch(UUID, UUID);
CREATE OR REPLACE FUNCTION public.archive_resource_to_batch(
  p_resource_id UUID,
  p_batch_id UUID,
  p_archive_folder_id UUID DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.resources%ROWTYPE;
  archive_id UUID;
  folder_row public.archive_folders%ROWTYPE;
  archive_lab_section UUID;
  restore_lab_section UUID;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO r FROM public.resources WHERE id = p_resource_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Resource not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT r.is_active THEN RAISE EXCEPTION 'Inactive resources cannot be archived.' USING ERRCODE = '23514'; END IF;
  IF r.is_archive THEN RAISE EXCEPTION 'Resource is already archived.' USING ERRCODE = '23514'; END IF;
  IF NOT EXISTS (SELECT 1 FROM archive_batches WHERE id = p_batch_id) THEN RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002'; END IF;

  IF p_archive_folder_id IS NOT NULL THEN
    SELECT * INTO folder_row FROM archive_folders
    WHERE id = p_archive_folder_id AND archive_batch_id = p_batch_id;
    IF NOT FOUND THEN RAISE EXCEPTION 'Archive destination folder not found in this batch.' USING ERRCODE = 'P0002'; END IF;
    IF folder_row.category_id IS DISTINCT FROM r.category_id
       OR folder_row.academic_year_id IS DISTINCT FROM r.academic_year_id
       OR folder_row.semester_id IS DISTINCT FROM r.semester_id THEN
      RAISE EXCEPTION 'Archive destination does not match the resource academic/category context.' USING ERRCODE = '23514';
    END IF;
  END IF;

  -- `archive_resources.lab_section_id` is deliberately the archive batch's
  -- Lab system-folder UUID, while `restore_lab_section_id` remains the live
  -- Vault system-folder UUID. They are different tables and must never be
  -- swapped. Resolve the historical archive section before inserting.
  IF (SELECT slug FROM categories WHERE id = r.category_id) = 'lab' THEN
    IF p_archive_folder_id IS NOT NULL THEN
      WITH RECURSIVE ancestry AS (
        SELECT id, parent_archive_folder_id, is_system_folder, system_key
        FROM archive_folders
        WHERE id = p_archive_folder_id AND archive_batch_id = p_batch_id
        UNION ALL
        SELECT parent.id, parent.parent_archive_folder_id, parent.is_system_folder, parent.system_key
        FROM ancestry a
        JOIN archive_folders parent ON parent.id = a.parent_archive_folder_id
        WHERE parent.archive_batch_id = p_batch_id
      )
      SELECT id INTO archive_lab_section
      FROM ancestry
      WHERE is_system_folder = TRUE AND system_key IS NOT NULL
      ORDER BY id
      LIMIT 1;
    ELSE
      SELECT af.id INTO archive_lab_section
      FROM resource_folders lf
      JOIN archive_folders af
        ON af.archive_batch_id = p_batch_id
       AND af.is_system_folder = TRUE
       AND af.system_key = lf.system_key
      WHERE lf.id = r.lab_section_id
        AND lf.is_system_folder = TRUE
      LIMIT 1;
    END IF;

    IF archive_lab_section IS NULL AND r.lab_section_id IS NOT NULL THEN
      RAISE EXCEPTION 'The Archive batch is missing the matching Lab system section.' USING ERRCODE = '23514';
    END IF;
    restore_lab_section := r.lab_section_id;
  ELSE
    archive_lab_section := NULL;
    restore_lab_section := NULL;
  END IF;

  INSERT INTO archive_resources (
    archive_batch_id, archive_folder_id, source_resource_id,
    title, description, file_name, file_type, file_size, storage_path, external_url,
    category_id, subject_id, uploaded_by, upload_date,
    academic_year_id, semester_id, lab_section_id,
    restore_academic_year_id, restore_semester_id, restore_folder_id, restore_lab_section_id
  ) VALUES (
    p_batch_id, p_archive_folder_id, r.id,
    r.title, r.description, r.file_name, r.file_type, r.file_size, r.storage_path, r.external_url,
    r.category_id, r.subject_id, r.uploaded_by, r.upload_date,
    r.academic_year_id, r.semester_id, archive_lab_section,
    r.academic_year_id, r.semester_id, r.folder_id, restore_lab_section
  )
  ON CONFLICT (archive_batch_id, source_resource_id) WHERE source_resource_id IS NOT NULL
  DO UPDATE SET
    archive_folder_id = EXCLUDED.archive_folder_id,
    title = EXCLUDED.title,
    description = EXCLUDED.description,
    academic_year_id = EXCLUDED.academic_year_id,
    semester_id = EXCLUDED.semester_id,
    file_name = EXCLUDED.file_name,
    file_type = EXCLUDED.file_type,
    file_size = EXCLUDED.file_size,
    storage_path = EXCLUDED.storage_path,
    external_url = EXCLUDED.external_url,
    category_id = EXCLUDED.category_id,
    subject_id = EXCLUDED.subject_id,
    uploaded_by = EXCLUDED.uploaded_by,
    upload_date = EXCLUDED.upload_date,
    lab_section_id = EXCLUDED.lab_section_id,
    restore_academic_year_id = EXCLUDED.restore_academic_year_id,
    restore_semester_id = EXCLUDED.restore_semester_id,
    restore_folder_id = EXCLUDED.restore_folder_id,
    restore_lab_section_id = EXCLUDED.restore_lab_section_id
  RETURNING id INTO archive_id;

  UPDATE resources
  SET is_archive = TRUE, archive_year = NULL, folder_id = NULL
  WHERE id = r.id;

  RETURN json_build_object('resource_id', r.id, 'archive_batch_id', p_batch_id, 'archive_resource_id', archive_id);
END;
$$;

-- 8. Semester archive now archives resources independently at the selected
-- batch/category/year/semester root. Existing active folders are not cloned.
CREATE OR REPLACE FUNCTION public.archive_semester_to_batch(p_semester_id UUID, p_batch_id UUID)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  count_archived INTEGER := 0;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501'; END IF;
  IF NOT EXISTS (SELECT 1 FROM archive_batches WHERE id = p_batch_id) THEN RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002'; END IF;

  FOR r IN
    SELECT id FROM resources
    WHERE semester_id = p_semester_id AND is_active = TRUE AND is_archive = FALSE
    ORDER BY upload_date, id
  LOOP
    PERFORM public.archive_resource_to_batch(r.id, p_batch_id, NULL);
    count_archived := count_archived + 1;
  END LOOP;

  RETURN json_build_object('semester_id', p_semester_id, 'archive_batch_id', p_batch_id, 'resource_count', count_archived);
END;
$$;

-- 9. Archive an active folder as an independent Archive folder subtree.
CREATE OR REPLACE FUNCTION public.archive_folder_to_batch(
  p_folder_id UUID,
  p_batch_id UUID,
  p_parent_archive_folder_id UUID DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  root public.resource_folders%ROWTYPE;
  destination UUID;
  r RECORD;
  child RECORD;
  archived_count INTEGER := 0;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO root FROM resource_folders WHERE id = p_folder_id;
  IF NOT FOUND OR root.is_system_folder THEN RAISE EXCEPTION 'Active custom folder not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM archive_batches WHERE id = p_batch_id) THEN RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002'; END IF;

  INSERT INTO archive_folders (archive_batch_id, source_folder_id, parent_archive_folder_id, name, category_id, academic_year_id, semester_id, is_system_folder, system_key)
  VALUES (p_batch_id, NULL, p_parent_archive_folder_id, root.name, root.category_id, root.academic_year_id, root.semester_id, FALSE, NULL)
  RETURNING id INTO destination;

  FOR r IN SELECT id FROM resources WHERE folder_id = p_folder_id AND is_active = TRUE AND is_archive = FALSE LOOP
    PERFORM public.archive_resource_to_batch(r.id, p_batch_id, destination);
    archived_count := archived_count + 1;
  END LOOP;

  FOR child IN SELECT id FROM resource_folders WHERE parent_folder_id = p_folder_id AND is_system_folder = FALSE LOOP
    PERFORM public.archive_folder_to_batch(child.id, p_batch_id, destination);
  END LOOP;

  DELETE FROM resource_folders WHERE id = p_folder_id AND is_system_folder = FALSE;

  RETURN json_build_object('archive_folder_id', destination, 'resource_count', archived_count);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_folder_to_batch(UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_folder_to_batch(UUID,UUID,UUID) TO authenticated;

-- 9. Restore removes the archive placement and returns the canonical resource
-- to its saved active location. Direct-to-Archive resources have no saved
-- active destination and must be restored with explicit context by the UI.
DROP FUNCTION IF EXISTS public.restore_resource_from_archive(UUID, UUID);
CREATE OR REPLACE FUNCTION public.restore_resource_from_archive(
  p_resource_id UUID,
  p_batch_id UUID,
  p_academic_year_id UUID DEFAULT NULL,
  p_semester_id UUID DEFAULT NULL,
  p_folder_id UUID DEFAULT NULL,
  p_lab_section_id UUID DEFAULT NULL
)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  ar public.archive_resources%ROWTYPE;
  restore_year UUID;
  restore_semester UUID;
  restore_folder UUID;
  restore_lab UUID;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO ar FROM archive_resources
  WHERE source_resource_id = p_resource_id AND archive_batch_id = p_batch_id
  ORDER BY id DESC LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Archived resource not found in this batch.' USING ERRCODE = 'P0002'; END IF;

  restore_year := COALESCE(p_academic_year_id, ar.restore_academic_year_id);
  restore_semester := COALESCE(p_semester_id, ar.restore_semester_id);
  restore_folder := COALESCE(p_folder_id, ar.restore_folder_id);
  restore_lab := COALESCE(p_lab_section_id, ar.restore_lab_section_id);

  -- Direct-to-Archive Lab uploads expose the archive batch's system-folder
  -- UUID to the UI. Convert that historical UUID back to the live Vault Lab
  -- section before touching resources.lab_section_id. Saved restore values from
  -- an active resource are already live UUIDs and therefore pass through.
  IF restore_lab IS NOT NULL AND EXISTS (
    SELECT 1 FROM archive_folders af
    WHERE af.id = restore_lab
      AND af.archive_batch_id = p_batch_id
      AND af.is_system_folder = TRUE
      AND af.system_key IS NOT NULL
  ) THEN
    SELECT rf.id INTO restore_lab
    FROM archive_folders af
    JOIN resource_folders rf
      ON rf.is_system_folder = TRUE
     AND rf.system_key = af.system_key
    WHERE af.id = restore_lab
    LIMIT 1;
  END IF;

  IF restore_year IS NULL OR restore_semester IS NULL THEN
    RAISE EXCEPTION 'A restore destination is required for this Archive resource.' USING ERRCODE = '23514';
  END IF;

  IF restore_folder IS NOT NULL AND NOT EXISTS (SELECT 1 FROM resource_folders WHERE id = restore_folder AND category_id = ar.category_id AND academic_year_id = restore_year AND semester_id = restore_semester) THEN
    restore_folder := NULL;
  END IF;
  IF restore_lab IS NOT NULL AND NOT EXISTS (SELECT 1 FROM resource_folders WHERE id = restore_lab AND is_system_folder = TRUE AND category_id = ar.category_id) THEN
    restore_lab := NULL;
  END IF;

  UPDATE resources
  SET is_archive = FALSE,
      archive_year = NULL,
      academic_year_id = restore_year,
      semester_id = restore_semester,
      folder_id = restore_folder,
      lab_section_id = restore_lab
  WHERE id = p_resource_id;

  DELETE FROM archive_resources WHERE id = ar.id;

  RETURN json_build_object('resource_id', p_resource_id, 'restored', TRUE, 'folder_id', restore_folder);
END;
$$;

REVOKE ALL ON FUNCTION public.create_archive_folder(UUID,TEXT,UUID,UUID,UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_archive_folder(UUID,TEXT,UUID,UUID,UUID,UUID,UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.archive_resource_to_batch(UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_resource_to_batch(UUID,UUID,UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.archive_semester_to_batch(UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_semester_to_batch(UUID,UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.restore_resource_from_archive(UUID,UUID,UUID,UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_resource_from_archive(UUID,UUID,UUID,UUID,UUID,UUID) TO authenticated;

-- 10. Public statistics now count the entire library, including Archive, and
-- semester totals work for folderless resources because context is explicit.
-- The v2 name prevents an older deployed RPC from silently serving the homepage
-- the previous active-only total.
CREATE OR REPLACE FUNCTION public.get_public_resource_counts_v2()
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT json_build_object(
    'total_resources', (SELECT count(*) FROM resources WHERE is_active = TRUE),
    'by_semester', (
      SELECT coalesce(json_agg(row_to_json(t)), '[]'::json)
      FROM (
        SELECT sem.semester_number, sem.label AS semester_label,
               count(r.id) FILTER (WHERE r.is_active = TRUE) AS resource_count
        FROM semesters sem
        LEFT JOIN resources r ON r.semester_id = sem.id
        GROUP BY sem.id, sem.semester_number, sem.label
        ORDER BY sem.semester_number
      ) t
    )
  )
$$;

CREATE OR REPLACE FUNCTION public.get_public_resource_counts()
RETURNS json
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT public.get_public_resource_counts_v2();
$$;

REVOKE ALL ON FUNCTION public.get_public_resource_counts_v2() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_resource_counts_v2() TO anon, authenticated;
REVOKE ALL ON FUNCTION public.get_public_resource_counts() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_public_resource_counts() TO anon, authenticated;

-- 10. View now works for folderless active resources.
DROP VIEW IF EXISTS public.resources_with_context;
CREATE OR REPLACE VIEW public.resources_with_context
WITH (security_invoker = on) AS
SELECT
  r.id, r.title, r.description, r.file_name, r.file_type, r.file_size, r.storage_path,
  r.uploaded_by, r.upload_date, r.updated_at, r.is_archive, r.archive_year, r.is_active,
  r.external_url, c.id AS category_id, c.name AS category_name, c.slug AS category_slug,
  r.folder_id, f.name AS folder_name, f.parent_folder_id AS folder_parent_id,
  f.is_system_folder AS folder_is_system_folder, f.system_key AS folder_system_key,
  r.subject_id, s.name AS subject_name, s.subject_code,
  r.semester_id, sem.label AS semester_label, sem.semester_number, sem.semester_type,
  r.academic_year_id, ay.label AS academic_year_label, ay.year_number AS academic_year_number,
  r.lab_section_id
FROM public.resources r
JOIN public.categories c ON c.id = r.category_id
LEFT JOIN public.resource_folders f ON f.id = r.folder_id
LEFT JOIN public.subjects s ON s.id = r.subject_id
LEFT JOIN public.semesters sem ON sem.id = r.semester_id
LEFT JOIN public.academic_years ay ON ay.id = r.academic_year_id;

COMMENT ON VIEW public.resources_with_context IS
  'Resource context view. Academic year/semester are explicit location fields; folder_id is optional. Subject remains optional metadata.';

COMMIT;

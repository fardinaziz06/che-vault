-- ChE Vault — Migration 032
-- Archive Lab mapping repair + independent Archive safety hardening
--
-- This migration is intentionally replay-safe and should be applied AFTER
-- Migration 031. It repairs installations that already ran an earlier 031
-- revision where archive_resources.lab_section_id could incorrectly receive a
-- live resource_folders UUID and restore_resource_from_archive could pass an
-- archive_folders UUID back into resources.lab_section_id.

BEGIN;

-- Keep the archive placement column tied to the archive folder table.
ALTER TABLE public.archive_resources
  DROP CONSTRAINT IF EXISTS archive_resources_lab_section_id_fkey;
ALTER TABLE public.archive_resources
  ADD CONSTRAINT archive_resources_lab_section_id_fkey
  FOREIGN KEY (lab_section_id) REFERENCES public.archive_folders(id) ON DELETE SET NULL;

-- Repair saved restore destinations only where an archive system-folder UUID
-- was accidentally stored. Direct-to-Archive rows have NULL restore_* context,
-- so they remain explicit-destination restores rather than becoming silently
-- mapped to an active Lab section.
UPDATE public.archive_resources ar
SET restore_lab_section_id = rf.id
FROM public.archive_folders af
JOIN public.resource_folders rf
  ON rf.is_system_folder = TRUE
 AND rf.system_key = af.system_key
WHERE af.id = ar.restore_lab_section_id
  AND af.archive_batch_id = ar.archive_batch_id
  AND af.is_system_folder = TRUE
  AND af.system_key IS NOT NULL
  AND ar.restore_academic_year_id IS NOT NULL
  AND ar.restore_semester_id IS NOT NULL;

-- Rebuild the archive placement RPC with strict separation between live and
-- archived Lab section identifiers.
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
    file_name = EXCLUDED.file_name,
    file_type = EXCLUDED.file_type,
    file_size = EXCLUDED.file_size,
    storage_path = EXCLUDED.storage_path,
    external_url = EXCLUDED.external_url,
    category_id = EXCLUDED.category_id,
    subject_id = EXCLUDED.subject_id,
    uploaded_by = EXCLUDED.uploaded_by,
    upload_date = EXCLUDED.upload_date,
    academic_year_id = EXCLUDED.academic_year_id,
    semester_id = EXCLUDED.semester_id,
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

-- Rebuild restore so UI-supplied archive Lab IDs are converted to live Lab IDs.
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

  IF restore_folder IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM resource_folders
    WHERE id = restore_folder
      AND is_system_folder = FALSE
      AND category_id = ar.category_id
      AND academic_year_id = restore_year
      AND semester_id = restore_semester
  ) THEN
    restore_folder := NULL;
  END IF;

  IF restore_lab IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM resource_folders
    WHERE id = restore_lab AND is_system_folder = TRUE AND category_id = ar.category_id
  ) THEN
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

  RETURN json_build_object('resource_id', p_resource_id, 'restored', TRUE, 'folder_id', restore_folder, 'lab_section_id', restore_lab);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_resource_to_batch(UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_resource_to_batch(UUID,UUID,UUID) TO authenticated;
REVOKE ALL ON FUNCTION public.restore_resource_from_archive(UUID,UUID,UUID,UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.restore_resource_from_archive(UUID,UUID,UUID,UUID,UUID,UUID) TO authenticated;

-- Rebuild folder-to-batch placement as well, so an installation that already
-- applied an older 031 cannot attach a new root under a different batch or
-- under a mismatched category/semester context.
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
  child_result json;
  archived_count INTEGER := 0;
BEGIN
  IF NOT is_admin() THEN RAISE EXCEPTION 'Not authorized.' USING ERRCODE = '42501'; END IF;
  SELECT * INTO root FROM resource_folders WHERE id = p_folder_id;
  IF NOT FOUND OR root.is_system_folder THEN RAISE EXCEPTION 'Active custom folder not found.' USING ERRCODE = 'P0002'; END IF;
  IF NOT EXISTS (SELECT 1 FROM archive_batches WHERE id = p_batch_id) THEN RAISE EXCEPTION 'Archive batch not found.' USING ERRCODE = 'P0002'; END IF;

  IF p_parent_archive_folder_id IS NOT NULL THEN
    IF NOT EXISTS (
      SELECT 1 FROM archive_folders
      WHERE id = p_parent_archive_folder_id AND archive_batch_id = p_batch_id
    ) THEN
      RAISE EXCEPTION 'Parent archive folder does not belong to this batch.' USING ERRCODE = '23503';
    END IF;

    IF EXISTS (
      SELECT 1 FROM archive_folders parent
      WHERE parent.id = p_parent_archive_folder_id
        AND NOT parent.is_system_folder
        AND (
          parent.category_id IS DISTINCT FROM root.category_id
          OR parent.academic_year_id IS DISTINCT FROM root.academic_year_id
          OR parent.semester_id IS DISTINCT FROM root.semester_id
        )
    ) THEN
      RAISE EXCEPTION 'Archive folder context must match the parent folder.' USING ERRCODE = '23514';
    END IF;

    IF EXISTS (
      SELECT 1 FROM archive_folders parent
      WHERE parent.id = p_parent_archive_folder_id
        AND parent.is_system_folder
        AND (
          (SELECT slug FROM categories WHERE id = root.category_id) <> 'lab'
          OR parent.category_id IS DISTINCT FROM root.category_id
        )
    ) THEN
      RAISE EXCEPTION 'Only Lab folders may be placed under a Lab system section.' USING ERRCODE = '23514';
    END IF;
  END IF;

  INSERT INTO archive_folders (archive_batch_id, source_folder_id, parent_archive_folder_id, name, category_id, academic_year_id, semester_id, is_system_folder, system_key)
  VALUES (p_batch_id, NULL, p_parent_archive_folder_id, root.name, root.category_id, root.academic_year_id, root.semester_id, FALSE, NULL)
  RETURNING id INTO destination;

  FOR r IN SELECT id FROM resources WHERE folder_id = p_folder_id AND is_active = TRUE AND is_archive = FALSE LOOP
    PERFORM public.archive_resource_to_batch(r.id, p_batch_id, destination);
    archived_count := archived_count + 1;
  END LOOP;

  FOR child IN SELECT id FROM resource_folders WHERE parent_folder_id = p_folder_id AND is_system_folder = FALSE LOOP
    child_result := public.archive_folder_to_batch(child.id, p_batch_id, destination);
    archived_count := archived_count + COALESCE((child_result->>'resource_count')::INTEGER, 0);
  END LOOP;

  DELETE FROM resource_folders WHERE id = p_folder_id AND is_system_folder = FALSE;

  RETURN json_build_object('archive_folder_id', destination, 'resource_count', archived_count);
END;
$$;

REVOKE ALL ON FUNCTION public.archive_folder_to_batch(UUID,UUID,UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.archive_folder_to_batch(UUID,UUID,UUID) TO authenticated;

-- Homepage totals deliberately include Archive and folderless resources.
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

COMMIT;

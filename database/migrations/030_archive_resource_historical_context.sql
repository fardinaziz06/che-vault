-- ChE Vault — Migration 030
-- Persist historical academic context directly on archive resource snapshots.
--
-- Why this exists:
--   archive_resources originally stored only archive_folder_id for historical
--   location. Older snapshots can have incomplete folder context, which lets
--   a category show resources while its Year/Semester drill-down reports 0.
--   A historical resource must carry enough context to navigate its snapshot
--   without depending on the current live folders or on optional subject data.
--
-- This migration is non-destructive and safe to re-run.

ALTER TABLE public.archive_resources
  ADD COLUMN IF NOT EXISTS academic_year_id UUID REFERENCES public.academic_years(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS semester_id UUID REFERENCES public.semesters(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS lab_section_id UUID REFERENCES public.resource_folders(id) ON DELETE SET NULL;

-- 1. Repair archive-folder context from the surviving source-folder tree when
-- available. This also works for snapshots created before 028/029.
WITH RECURSIVE source_chain AS (
  SELECT
    af.id AS archive_folder_id,
    sf.id AS source_folder_id,
    sf.parent_folder_id,
    sf.category_id,
    sf.academic_year_id,
    sf.semester_id,
    sf.is_system_folder,
    0 AS depth,
    ARRAY[sf.id]::uuid[] AS path
  FROM public.archive_folders af
  JOIN public.resource_folders sf ON sf.id = af.source_folder_id

  UNION ALL

  SELECT
    sc.archive_folder_id,
    parent.id,
    parent.parent_folder_id,
    parent.category_id,
    parent.academic_year_id,
    parent.semester_id,
    parent.is_system_folder,
    sc.depth + 1,
    sc.path || parent.id
  FROM source_chain sc
  JOIN public.resource_folders parent ON parent.id = sc.parent_folder_id
  WHERE sc.depth < 100
    AND NOT (parent.id = ANY(sc.path))
),
resolved_source AS (
  SELECT
    archive_folder_id,
    (array_agg(category_id ORDER BY depth) FILTER (WHERE category_id IS NOT NULL))[1] AS category_id,
    (array_agg(academic_year_id ORDER BY depth) FILTER (WHERE academic_year_id IS NOT NULL))[1] AS academic_year_id,
    (array_agg(semester_id ORDER BY depth) FILTER (WHERE semester_id IS NOT NULL))[1] AS semester_id
  FROM source_chain
  GROUP BY archive_folder_id
)
UPDATE public.archive_folders af
SET
  category_id = COALESCE(af.category_id, rs.category_id),
  academic_year_id = COALESCE(af.academic_year_id, rs.academic_year_id),
  semester_id = COALESCE(af.semester_id, rs.semester_id)
FROM resolved_source rs
WHERE af.id = rs.archive_folder_id
  AND (
    (af.category_id IS NULL AND rs.category_id IS NOT NULL)
    OR (af.academic_year_id IS NULL AND rs.academic_year_id IS NOT NULL)
    OR (af.semester_id IS NULL AND rs.semester_id IS NOT NULL)
  );

-- 2. Persist the resolved folder-tree context onto each archived resource.
-- Snapshot-folder ancestry is preferred; no live data is changed.
WITH RECURSIVE resource_chain AS (
  SELECT
    ar.id AS archive_resource_id,
    af.id AS folder_id,
    af.parent_archive_folder_id,
    af.category_id,
    af.academic_year_id,
    af.semester_id,
    af.is_system_folder,
    0 AS depth,
    ARRAY[af.id]::uuid[] AS path
  FROM public.archive_resources ar
  JOIN public.archive_folders af ON af.id = ar.archive_folder_id

  UNION ALL

  SELECT
    rc.archive_resource_id,
    parent.id,
    parent.parent_archive_folder_id,
    parent.category_id,
    parent.academic_year_id,
    parent.semester_id,
    parent.is_system_folder,
    rc.depth + 1,
    rc.path || parent.id
  FROM resource_chain rc
  JOIN public.archive_folders parent
    ON parent.id = rc.parent_archive_folder_id
  WHERE rc.depth < 100
    AND NOT (parent.id = ANY(rc.path))
),
resolved_resource_folder AS (
  SELECT
    archive_resource_id,
    (array_agg(category_id ORDER BY depth) FILTER (WHERE category_id IS NOT NULL))[1] AS category_id,
    (array_agg(academic_year_id ORDER BY depth) FILTER (WHERE academic_year_id IS NOT NULL))[1] AS academic_year_id,
    (array_agg(semester_id ORDER BY depth) FILTER (WHERE semester_id IS NOT NULL))[1] AS semester_id,
    (array_agg(folder_id ORDER BY depth) FILTER (WHERE is_system_folder IS TRUE))[1] AS lab_section_id
  FROM resource_chain
  GROUP BY archive_resource_id
)
UPDATE public.archive_resources ar
SET
  category_id = COALESCE(ar.category_id, rrf.category_id),
  academic_year_id = COALESCE(ar.academic_year_id, rrf.academic_year_id),
  semester_id = COALESCE(ar.semester_id, rrf.semester_id),
  lab_section_id = COALESCE(ar.lab_section_id, rrf.lab_section_id)
FROM resolved_resource_folder rrf
WHERE ar.id = rrf.archive_resource_id
  AND (
    (ar.category_id IS NULL AND rrf.category_id IS NOT NULL)
    OR (ar.academic_year_id IS NULL AND rrf.academic_year_id IS NOT NULL)
    OR (ar.semester_id IS NULL AND rrf.semester_id IS NOT NULL)
    OR (ar.lab_section_id IS NULL AND rrf.lab_section_id IS NOT NULL)
  );

-- 3. If a legacy snapshot still has no folder context, use the retained
-- subject -> semester -> academic-year relationship to fill only blanks.
UPDATE public.archive_resources ar
SET
  semester_id = COALESCE(ar.semester_id, s.semester_id),
  academic_year_id = COALESCE(ar.academic_year_id, sem.academic_year_id)
FROM public.subjects s
JOIN public.semesters sem ON sem.id = s.semester_id
WHERE s.id = ar.subject_id
  AND (ar.semester_id IS NULL OR ar.academic_year_id IS NULL);

-- 4. Future archives become self-contained. Context is resolved from the
-- complete source-folder ancestor chain, with subject metadata as fallback.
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
  historical_year UUID;
  historical_semester UUID;
  historical_lab UUID;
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

  -- Resolve context from the complete live folder ancestor chain before the
  -- live resource is detached. The nearest populated value wins.
  WITH RECURSIVE folder_chain AS (
    SELECT
      f.id,
      f.parent_folder_id,
      f.academic_year_id,
      f.semester_id,
      f.is_system_folder,
      0 AS depth,
      ARRAY[f.id]::uuid[] AS path
    FROM public.resource_folders f
    WHERE f.id = r.folder_id

    UNION ALL

    SELECT
      parent.id,
      parent.parent_folder_id,
      parent.academic_year_id,
      parent.semester_id,
      parent.is_system_folder,
      fc.depth + 1,
      fc.path || parent.id
    FROM folder_chain fc
    JOIN public.resource_folders parent ON parent.id = fc.parent_folder_id
    WHERE fc.depth < 100
      AND NOT (parent.id = ANY(fc.path))
  )
  SELECT
    (array_agg(academic_year_id ORDER BY depth) FILTER (WHERE academic_year_id IS NOT NULL))[1],
    (array_agg(semester_id ORDER BY depth) FILTER (WHERE semester_id IS NOT NULL))[1],
    (array_agg(id ORDER BY depth) FILTER (WHERE is_system_folder IS TRUE))[1]
  INTO historical_year, historical_semester, historical_lab
  FROM folder_chain;

  IF historical_semester IS NULL AND r.subject_id IS NOT NULL THEN
    SELECT s.semester_id, sem.academic_year_id
    INTO historical_semester, historical_year
    FROM public.subjects s
    JOIN public.semesters sem ON sem.id = s.semester_id
    WHERE s.id = r.subject_id;
  END IF;

  archive_folder := public.snapshot_resource_folder(r.folder_id, p_batch_id);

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
    upload_date,
    academic_year_id,
    semester_id,
    lab_section_id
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
    r.upload_date,
    historical_year,
    historical_semester,
    historical_lab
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
    lab_section_id = EXCLUDED.lab_section_id
  RETURNING id INTO archive_resource_id;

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

COMMENT ON COLUMN public.archive_resources.academic_year_id IS
  'Historical academic year captured at archive time; independent of current live folder metadata.';
COMMENT ON COLUMN public.archive_resources.semester_id IS
  'Historical semester captured at archive time; independent of current live folder metadata.';
COMMENT ON COLUMN public.archive_resources.lab_section_id IS
  'Historical Lab system section captured at archive time when applicable.';

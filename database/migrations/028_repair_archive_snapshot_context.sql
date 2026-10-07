-- ChE Vault — Migration 028
-- Repair incomplete historical archive-folder context created by earlier
-- archive backfills/deployments.
--
-- Archive resources intentionally store their historical location as
-- archive_resources.archive_folder_id. Academic year / semester context lives
-- on archive_folders and may be inherited from an ancestor (for example a Lab
-- section system folder has no year/semester of its own). This migration fills
-- missing category/year/semester values on archive_folders from the nearest
-- available ancestor in the same archive batch and repairs a missing resource
-- category from its snapshot folder.
--
-- The operation is non-destructive: it does not delete resources, folders,
-- Storage objects, or live resource rows. It is safe to re-run.

WITH RECURSIVE archive_ancestry AS (
  SELECT
    f.id AS target_id,
    f.id AS node_id,
    f.parent_archive_folder_id,
    f.category_id,
    f.academic_year_id,
    f.semester_id,
    ARRAY[f.id]::uuid[] AS path,
    0 AS depth
  FROM public.archive_folders f

  UNION ALL

  SELECT
    a.target_id,
    parent.id AS node_id,
    parent.parent_archive_folder_id,
    parent.category_id,
    parent.academic_year_id,
    parent.semester_id,
    a.path || parent.id,
    a.depth + 1
  FROM archive_ancestry a
  JOIN public.archive_folders parent
    ON parent.id = a.parent_archive_folder_id
  WHERE a.depth < 100
    AND NOT (parent.id = ANY(a.path))
),
resolved AS (
  SELECT
    target_id,
    (array_agg(category_id ORDER BY depth) FILTER (WHERE category_id IS NOT NULL))[1] AS category_id,
    (array_agg(academic_year_id ORDER BY depth) FILTER (WHERE academic_year_id IS NOT NULL))[1] AS academic_year_id,
    (array_agg(semester_id ORDER BY depth) FILTER (WHERE semester_id IS NOT NULL))[1] AS semester_id
  FROM archive_ancestry
  GROUP BY target_id
)
UPDATE public.archive_folders f
SET
  category_id = COALESCE(f.category_id, r.category_id),
  academic_year_id = COALESCE(f.academic_year_id, r.academic_year_id),
  semester_id = COALESCE(f.semester_id, r.semester_id)
FROM resolved r
WHERE f.id = r.target_id
  AND (
    (f.category_id IS NULL AND r.category_id IS NOT NULL)
    OR (f.academic_year_id IS NULL AND r.academic_year_id IS NOT NULL)
    OR (f.semester_id IS NULL AND r.semester_id IS NOT NULL)
  );

UPDATE public.archive_resources ar
SET category_id = af.category_id
FROM public.archive_folders af
WHERE af.id = ar.archive_folder_id
  AND ar.category_id IS NULL
  AND af.category_id IS NOT NULL;

COMMENT ON TABLE public.archive_folders IS
  'Historical folder snapshots for Archive batches. Academic year and semester may be inherited from ancestors; Migration 028 repairs missing snapshot context without deleting data.';

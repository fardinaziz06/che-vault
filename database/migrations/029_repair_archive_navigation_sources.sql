-- ChE Vault — Migration 029
-- Repair remaining historical Archive navigation context using surviving
-- source-folder ancestry or an unambiguous subject -> semester -> year path.
--
-- Migration 028 repairs context already present on archived-folder ancestors.
-- This migration covers older snapshots where an archive folder retained a
-- source_folder_id but the snapshot itself lost year/semester/category values,
-- or where the archived resource still retains a subject_id that identifies a
-- single semester/year for the whole archive-folder subtree.
--
-- Non-destructive and safe to re-run. It never deletes or moves resources,
-- folders, or Storage objects.

-- 1. Prefer surviving source-folder metadata. Walk source-folder ancestors so
-- a child source folder with missing context can inherit its parent context.
WITH RECURSIVE source_chain AS (
  SELECT
    af.id AS archive_folder_id,
    sf.id AS source_folder_id,
    sf.parent_folder_id,
    sf.category_id,
    sf.academic_year_id,
    sf.semester_id,
    sf.is_system_folder,
    sf.system_key,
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
    parent.system_key,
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

-- 2. For snapshot folders still missing academic context after step 1, infer
-- it from archived resources anywhere in that folder's descendant subtree,
-- but only when every participating resource agrees on exactly one semester
-- and academic year. This prevents a mixed subtree from being assigned to an
-- arbitrary year.
WITH RECURSIVE archive_descendants AS (
  SELECT
    af.id AS ancestor_id,
    af.id AS descendant_id,
    ARRAY[af.id]::uuid[] AS path,
    0 AS depth
  FROM public.archive_folders af

  UNION ALL

  SELECT
    ad.ancestor_id,
    child.id,
    ad.path || child.id,
    ad.depth + 1
  FROM archive_descendants ad
  JOIN public.archive_folders child
    ON child.parent_archive_folder_id = ad.descendant_id
  WHERE ad.depth < 100
    AND NOT (child.id = ANY(ad.path))
),
subject_context AS (
  SELECT
    ad.ancestor_id AS archive_folder_id,
    s.semester_id,
    sem.academic_year_id,
    count(*) AS resource_count
  FROM archive_descendants ad
  JOIN public.archive_resources ar
    ON ar.archive_folder_id = ad.descendant_id
  JOIN public.subjects s
    ON s.id = ar.subject_id
  JOIN public.semesters sem
    ON sem.id = s.semester_id
  GROUP BY ad.ancestor_id, s.semester_id, sem.academic_year_id
),
one_context AS (
  SELECT
    archive_folder_id,
    min(semester_id) AS semester_id,
    min(academic_year_id) AS academic_year_id
  FROM subject_context
  GROUP BY archive_folder_id
  HAVING count(*) = 1
)
UPDATE public.archive_folders af
SET
  semester_id = COALESCE(af.semester_id, oc.semester_id),
  academic_year_id = COALESCE(af.academic_year_id, oc.academic_year_id)
FROM one_context oc
WHERE af.id = oc.archive_folder_id
  AND (af.semester_id IS NULL OR af.academic_year_id IS NULL);

-- 3. Keep archive_resources.category_id aligned with the final snapshot
-- folder category when that historical column is missing.
UPDATE public.archive_resources ar
SET category_id = af.category_id
FROM public.archive_folders af
WHERE af.id = ar.archive_folder_id
  AND ar.category_id IS NULL
  AND af.category_id IS NOT NULL;

COMMENT ON TABLE public.archive_folders IS
  'Historical folder snapshots for Archive batches. Academic context is resolved from snapshot ancestors first; 028/029 repair missing context from surviving source folders or unambiguous subject metadata.';

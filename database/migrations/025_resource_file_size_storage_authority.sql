-- =============================================================
-- Migration: 025_resource_file_size_storage_authority.sql
-- ChE Vault — Let Supabase Storage own the academic resource size limit
-- =============================================================
-- Purpose:
--   The original resources table imposed a hard-coded 25 MB ceiling on
--   resources.file_size. That ceiling duplicated the Storage bucket limit
--   and prevented the application from taking advantage of a larger
--   bucket limit later. Academic resource size is now governed by
--   Supabase Storage's global/bucket setting; the database only records
--   that the stored size is positive.
--
-- Important:
--   * Do NOT modify or rerun historical migrations 005/006.
--   * This migration changes only the live resources.file_size constraint.
--   * File type validation and filename safety remain unchanged.
-- =============================================================

BEGIN;

ALTER TABLE public.resources
  DROP CONSTRAINT IF EXISTS resources_file_size_check;

ALTER TABLE public.resources
  ADD CONSTRAINT resources_file_size_check
  CHECK (file_size > 0);

COMMENT ON COLUMN public.resources.file_size IS
  'File size in bytes. The database records the actual size and requires it to be positive; the maximum object size is enforced by Supabase Storage global/bucket configuration.';

COMMIT;

-- =============================================================
-- End of migration 025_resource_file_size_storage_authority.sql
-- =============================================================

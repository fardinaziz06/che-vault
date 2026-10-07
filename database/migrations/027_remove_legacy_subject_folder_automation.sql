-- ChE Vault — Migration 027
-- Remove legacy Subject -> Vault-folder automation from older deployments.
--
-- Migration 026 made Subjects optional metadata and changed the active Vault
-- hierarchy to Category -> Academic Year -> Semester -> Folder -> Resource.
-- Some older environments may still contain an unmanaged trigger on public.subjects
-- that creates a matching resource_folders row. That conflicts with the current
-- folder-first model and causes admins to see a subject-looking folder that is
-- not intentionally created by the Resource Manager.
--
-- This migration only drops non-internal triggers on public.subjects whose trigger
-- function body references resource_folders. The normal updated_at trigger is
-- explicitly preserved. Existing folder rows are NOT deleted because resources
-- may already reference them.
--
-- Deployment note: Migration 026 is also made replay-safe for its existing
-- `resources_archive_state_check` constraint. That does not change the schema;
-- it only prevents an already-present constraint from blocking a full migration
-- script replay before this migration can run. On a database already at 026,
-- 027 is still the only migration needed for the legacy Subject -> folder
-- automation cleanup.

DO $$
DECLARE
  trigger_row RECORD;
BEGIN
  FOR trigger_row IN
    SELECT
      t.tgname,
      pg_get_functiondef(t.tgfoid) AS function_def
    FROM pg_trigger t
    JOIN pg_class c ON c.oid = t.tgrelid
    WHERE c.oid = 'public.subjects'::regclass
      AND NOT t.tgisinternal
      AND t.tgname <> 'trg_subjects_updated_at'
      AND pg_get_functiondef(t.tgfoid) ILIKE '%resource_folders%'
  LOOP
    EXECUTE format(
      'DROP TRIGGER IF EXISTS %I ON public.subjects',
      trigger_row.tgname
    );
  END LOOP;
END $$;

COMMENT ON TABLE public.subjects IS
  'Academic subjects are optional resource metadata. Migration 026 made Vault navigation folder-first; Migration 027 removes legacy subject-to-resource-folder automation.';


-- Optional post-deployment audit (run separately if desired):
-- SELECT tg.tgname
-- FROM pg_trigger AS tg
-- JOIN pg_class AS rel ON rel.oid = tg.tgrelid
-- WHERE rel.oid = 'public.subjects'::regclass
--   AND NOT tg.tgisinternal
--   AND tg.tgname <> 'trg_subjects_updated_at'
--   AND pg_get_functiondef(tg.tgfoid) ILIKE '%resource_folders%';
-- An empty result confirms that no remaining legacy Subject -> resource_folders
-- trigger is installed.

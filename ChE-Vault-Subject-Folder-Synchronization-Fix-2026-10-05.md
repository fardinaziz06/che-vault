# ChE Vault — Subject/Folder Synchronization Fix (2026-10-05)

## Root cause

The current Vault architecture is folder-first: a resource belongs to a real `resource_folders` row, while `subjects` are optional academic metadata. The repository's current `createSubject()` implementation **does not call `createFolder()`** and contains no Subject -> folder write path.

The duplicate-folder workflow came from older database state plus stale admin UI data: some deployments can still contain an unmanaged PostgreSQL trigger on `public.subjects` that creates a same-name `resource_folders` row. Separately, the Resource Manager upload dialog could be opened using an older in-memory academic structure, so a newly created subject was not reliably present in the Subject selector during the same session. That combination makes the admin see the subject in Academic Manager, fail to see it in Upload Resource, and then create a second folder manually using the same name.

A smaller client-side duplication path also existed: `AdminResourcesPage.js` owns the shared folder catalog, but the upload dialog callback previously appended the returned folder again. Repeated Create Folder submissions were separately possible before the dialog submit lock was added.

## Fix

- `database/migrations/027_remove_legacy_subject_folder_automation.sql` removes only non-internal `public.subjects` triggers whose function body references `resource_folders`. The normal `trg_subjects_updated_at` trigger and all existing folder/resource rows are preserved.
- `AdminResourcesPage.js` refreshes both the full academic structure and the complete subject table immediately before Upload Resource opens, so a subject created moments earlier is available in the upload dialog without a page reload.
- `folder.service.js#createFolder()` first looks for an existing case-insensitive folder with the same category/year/semester/parent context and reuses it. If two browser sessions race, a unique-index conflict is reconciled by loading the winning row instead of producing a second logical folder.
- `UploadResourceDialog.js` no longer appends a returned folder to the shared catalog; the page controller remains the single owner of that catalog.
- `FolderDialog.js` keeps the single-submit lock so one dialog instance cannot send duplicate create requests.
- `database/migrations/026_vault_folder_archive_architecture.sql` now guards the existing `resources_archive_state_check` constraint with a PostgreSQL catalog lookup. This is a replay-safety correction only; the intended constraint definition is unchanged and it prevents an already-present constraint from blocking deployment of Migration 027.

## Result

Creating a new subject no longer forces a duplicate folder workflow. The Subject remains a metadata record; it is not silently converted into a second Vault folder. Upload Resource sees the newest subject list, and an existing same-context folder is reused instead of creating another same-name folder. Any legacy Subject -> folder trigger is removed by Migration 027.

## Deployment note

For a database already at Migration 026, apply `database/migrations/027_remove_legacy_subject_folder_automation.sql` once. If your deployment process replays the full migration directory, the 026 archive-state constraint is now replay-safe for the duplicate-constraint error previously encountered, but production deployments should still prefer applying only unapplied migrations.

Migration 027 intentionally does not delete historical folders. Existing duplicate folders should be audited separately before any cleanup because resources or child folders may reference them. The optional audit query at the bottom of Migration 027 can confirm that no legacy Subject -> `resource_folders` trigger remains.

## Final integration correction — nested folder counts

During final regression testing, the Subject/folder synchronization update exposed that the previous hierarchical folder-count integration had been removed from the active Admin and Vault render paths. That produced the original symptom again: a parent folder could show `0` while its child folders contained resources.

The final release candidate restores `buildFolderResourceCounts()` as the single source of truth for folder badges. It is used at the semester-folder, nested-child, Lab-section, and folder-detail levels in active Vault/Resource Manager views. Archive snapshots use the same helper with their alternate parent/resource column names.

The visible resource list remains direct-resource-only; only the numeric folder total is recursive. This preserves navigation semantics while making totals consistent at every folder depth.

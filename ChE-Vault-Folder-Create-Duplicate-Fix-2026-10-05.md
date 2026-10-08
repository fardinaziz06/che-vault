# ChE Vault — Folder Creation Duplicate-Submit Fix (2026-10-05)

## Problem

The Management Center Resource Manager could create the same folder more than once when the Create Folder action was triggered repeatedly before the first asynchronous Supabase insert had finished. The dialog's confirm button stayed active while the request was in flight.

## Fix

- Added a single-submit guard to `components/dashboard/FolderDialog.js`.
- The confirm button is disabled and marked busy immediately before the create/rename/move callback runs, preventing repeated submissions from the same dialog instance.
- Updated the two Resource Manager folder-creation paths in `pages/admin/AdminResourcesPage.js` to upsert the returned folder into the in-memory catalog by folder ID instead of blindly appending it.

This keeps the change scoped to folder creation behavior and does not change the folder database schema or Storage behavior.

## Verification

The updated JavaScript files were syntax-checked after the patch. The existing `resource_folders` unique index remains the database-level protection against duplicate names within the same folder location.

## 2026-10-05 — Subject/folder synchronization repair

The observed duplicate-folder workflow was traced to a mismatch between the current folder-first Vault architecture and older subject-folder behavior in some deployments.

The current architecture treats Subjects as academic metadata and `resource_folders` as the actual Vault location. A legacy database trigger on `public.subjects` can still create a matching folder in older environments. The new migration `027_remove_legacy_subject_folder_automation.sql` removes only non-internal subject triggers whose function body references `resource_folders`; it deliberately leaves existing folder rows and the normal `trg_subjects_updated_at` trigger untouched.

The Management Center upload flow was also hardened so it refreshes the academic structure and the subject table immediately before opening Upload Resource. This makes a newly created subject available in the same session even when the previously loaded nested academic tree is stale. Folder catalog refresh remains part of the same pre-open refresh.

`createFolder()` now reuses an existing folder with the same case-insensitive name and exact category/year/semester/parent context instead of attempting a second insert. This prevents the old subject-folder row (or another existing row) from being duplicated through the UI.

The upload-side folder catalog still uses folder IDs as the source of truth; no subject is silently converted into a second custom folder.

### Required deployment step

Apply `database/migrations/027_remove_legacy_subject_folder_automation.sql` once to the live Supabase database. Existing folders are intentionally preserved; review and merge any historical duplicate rows separately after confirming whether resources reference them.

### Follow-up — subject/folder synchronization

A later regression investigation found that the duplicate workflow was not only a button-submission issue. Older deployments may still have a database-side Subject → `resource_folders` trigger, and the upload dialog needed a fresh Subject dataset when opened after Academic Manager changes. This release adds Migration 027 for the legacy trigger cleanup, refreshes the academic structure plus subjects immediately before Upload Resource opens, reuses an existing same-context folder in `createFolder()`, and removes the duplicate shared-catalog append from `UploadResourceDialog.js`.

## Final regression audit — folder counts

The folder-creation synchronization changes must not redefine how resource totals are calculated. The final implementation therefore keeps folder creation and folder counting separate: `createFolder()` handles identity/reuse, while `utils/folderCounts.js` handles descendant aggregation. This prevents the synchronization work from accidentally replacing hierarchical counts with `resource.folder_id === folder.id` direct matches.

A repository regression test now verifies that a parent with resources distributed across child and grandchild folders reports the full descendant total. Folder creation and resource counting are intentionally separate concerns: `createFolder()` handles folder identity/reuse, while `utils/folderCounts.js` handles descendant aggregation.

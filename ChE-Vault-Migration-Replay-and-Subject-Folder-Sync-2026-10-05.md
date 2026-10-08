# ChE Vault — Migration Replay Safety + Subject/Folder Sync Follow-up (2026-10-05)

## What was actually happening

The project uses a folder-first Vault model after Migration 026:

```text
Category
└── Academic Year
    └── Semester
        └── resource_folders
            └── resources
```

Subjects still exist in `subjects` because they are useful academic metadata, but the current application does not create a folder when `createSubject()` runs. Source inspection shows that `createSubject()` inserts only into `subjects`; there is no frontend Subject -> `createFolder()` call in the current codebase and no Subject -> folder trigger in the versioned SQL migrations.

The duplication symptom therefore points to **legacy database state in some deployments**, specifically a non-internal PostgreSQL trigger on `public.subjects` whose function references `resource_folders`. Migration 027 is designed to remove that legacy trigger while preserving the normal `trg_subjects_updated_at` trigger.

There was a second part to the workflow: `AdminResourcesPage.js` could hold an older academic structure after a Subject was added. Before this fix, the Upload Resource dialog could therefore omit the newly-created Subject. The admin then created a folder manually with the same visible name. That produced the apparent “the subject created a folder and Upload did not show it, so I created another one” duplication workflow.

## Why PostgreSQL reported the 42710 error

Migration 026 contained this statement in its original form:

```sql
ALTER TABLE public.resources
  ADD CONSTRAINT resources_archive_state_check
  CHECK (archive_year IS NULL OR archive_year BETWEEN 2000 AND 2100);
```

PostgreSQL does not support `ADD CONSTRAINT IF NOT EXISTS`. When a database already has that constraint and the migration file is replayed, PostgreSQL returns:

```text
ERROR: 42710: constraint "resources_archive_state_check" for relation "resources" already exists
```

The project copy of Migration 026 now wraps that exact `ADD CONSTRAINT` in a `pg_constraint` catalog check. The intended check expression is unchanged. If the constraint already exists, the migration skips only that `ADD` operation instead of failing at that point.

## Implementation behavior after the fix

### Academic Manager

Creating a Subject still creates **only a Subject**. The Subject is not mirrored into a new folder by frontend code.

### Upload Resource

When the dialog is opened, the controller now refreshes:

1. the full Year -> Semester academic structure;
2. the complete Subjects table; and
3. the folder catalog.

The fresh Subjects table is merged into the Year -> Semester tree used by the dialog. This means a Subject created in the same session is available without refreshing the browser page.

### Create Folder

`createFolder()` first checks for an existing folder with:

```text
case-insensitive name
+ same category
+ same academic year
+ same semester
+ same parent folder
```

If a match exists, that existing row is returned instead of creating a second one. A race between two sessions is also reconciled using the database unique index plus a follow-up lookup.

### Legacy trigger cleanup

Migration 027 scans `pg_trigger` for non-internal triggers on `public.subjects`, excluding `trg_subjects_updated_at`, and drops only triggers whose function definition references `resource_folders`. Existing folders and resources are not deleted.

### Previous duplicate protections retained

The folder dialog retains its immediate submit lock, and the shared folder catalog is updated by folder ID so a returned folder is not appended twice in memory.

## Why the old behavior looked like a counting problem

The earlier `Math-1229 -> 0 resources` symptom was a separate presentation bug: parent folders were counted using direct `resource.folder_id === folder.id` matches instead of aggregating descendants. That problem is addressed by the earlier nested-folder count repair and is independent from the Subject -> folder duplication workflow described here.

## Deployment

For a database that is already at Migration 026, run:

```text
database/migrations/027_remove_legacy_subject_folder_automation.sql
```

If a deployment tool replays the entire migration directory, the specific 026 duplicate-constraint failure is now guarded. Nevertheless, the project still treats migrations as ordered changes: apply only unapplied migrations to a production database when possible.

The existing duplicate folder rows are intentionally left in place. Before removing any historical duplicates, verify whether resources or child folders reference them.

## Verification performed in the project workspace

- Inspected all versioned SQL migrations for Subject -> `resource_folders` automation; none is defined in the repository.
- Inspected `createSubject()`; it inserts only into `subjects`.
- Inspected Resource Manager upload flow; confirmed fresh structure/subject/folder refresh occurs before dialog construction.
- Inspected folder creation; confirmed same-context reuse and race reconciliation.
- Inspected folder dialog; confirmed the single-submit guard remains.
- Updated the relevant architecture, database, and development documentation to distinguish repository behavior from legacy live-database state.
- JavaScript syntax checks and environment-generation checks are run before delivery.

## Final regression correction — hierarchical folder counts

The final review found that the Subject/folder synchronization wave had reverted the active folder badges to direct-resource-only counting. The parent-folder total could therefore show `0` while descendant folders held resources. The corrected release candidate restores `utils/folderCounts.js` as the single count implementation across active Vault, Management Center, and Archive views, and updates `folder.service.js#getFolderResourceCounts()` to use the same traversal. Archive snapshots pass `archive_folder_id` and `parent_archive_folder_id` explicitly. The folder detail resource list remains direct-only.

Focused regression coverage is provided by `scripts/test/folder_counts.test.mjs`.

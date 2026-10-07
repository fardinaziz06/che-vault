# ChE Vault Storage Architecture

> **Current release-candidate architecture (2026-10-05).** Migration 026 defines the current folder-first architecture in the repository. Live Supabase migration state must be verified directly; Migration 027 removes legacy Subject → folder automation on older deployments.

## Current model (Migration 026 — repository architecture)

The application now separates **Vault organization** from **physical Supabase Storage paths**.

The logical Vault hierarchy is:

```text
Active Vault
Category
└── Academic Year
    └── Semester
        └── Folder
            └── Resource
```

Lab is the only special active branch:

```text
Lab
├── Lab Reports
├── Quiz Notes
└── Lab & Quiz Questions
    └── Academic Year
        └── Semester
            └── Folder
                └── Resource
```

Archive is an independent logical destination:

```text
Archive
└── Batch 25
    └── Category
        └── Academic Year
            └── Semester
                └── Folder
                    └── Resource
```

`resource_folders` controls the logical Vault tree. Subjects remain available as optional resource metadata and are no longer the navigation hierarchy.

## Physical Storage policy

There is intentionally **no requirement for a Supabase Storage folder to mirror the Vault folder tree**.

This keeps database reorganization cheap and safe:

- Moving a resource between active Vault folders is a database `folder_id` change.
- Renaming a Vault folder does not rename a Storage object.
- Deleting an active folder does not require moving files in Storage.
- Archiving does not copy the Storage object.
- Archive placement is stored separately from the active Vault folder tree.
- Restoring from an archive snapshot reuses the same stored file.

### Legacy objects

Files uploaded before Migration 026 keep their historical path:

```text
<year>/<semester>/<subject>/<current|archive>/<file>
```

Those paths remain valid and are stored verbatim in `resources.storage_path`.

### New uploads

New uploads use the folder-aware path builder:

```text
category-<category-slug>/
year-<N>/
semester-<global>-<odd|even>/
<folder-name>-<short-folder-id>/
current/
<unique-file-name>
```

Example:

```text
category-books/year-2/semester-3-odd/core-textbooks-a1b2c3d4/current/thermodynamics_abc123.pdf
```

This physical path is only an implementation detail. The database `folder_id` is the authoritative active Vault location.

## Upload lifecycle

1. The admin selects Category, Academic Year, Semester, Folder, and optionally Subject.
2. `storage.service.js` resolves the folder context.
3. The file is validated for the supported resource extensions.
4. A unique file name is generated.
5. The file is uploaded into the private `resources` bucket.
6. The `resources` row stores the resulting `storage_path` and file metadata.
7. The Admin Resource Manager keeps the upload dialog open until the controller returns a successful result; a database failure triggers Storage cleanup and the failure is surfaced inline for retry.

The folder-aware Storage path builder keeps its slugging regexes and the status-segment import local to `services/core/storagePaths.js`; a missing helper dependency must never become an unhandled exception that closes the upload UI before Storage is reached.

Academic resources do **not** have a frontend 25 MB/50 MB application cap. Supabase Storage's configured bucket/project file-size setting is the authoritative maximum. The frontend validates file type and filename safety instead.

## Move vs Archive

### Move

Moving an active resource means changing its logical Vault location:

```text
resources.folder_id = destination_folder_id
```

No Storage copy or Storage move is required.

### Archive

Archiving is handled by the snapshot layer introduced in Migration 026. The archive tables preserve the historical folder/resource state while reusing the original `storage_path`.

The archive flow is therefore:

```text
resources
   ↓ snapshot metadata
archive_folders + archive_resources
   ↓
resources.is_archive = true
resources.folder_id = null
```

The Storage object itself is not duplicated.

## Restore

Restoring a resource calls the database RPC `restore_resource_from_archive`.

The RPC:

1. Finds the selected batch snapshot.
2. Reuses an existing active folder hierarchy where possible.
3. Recreates missing folders when the old active hierarchy was deleted.
4. Restores the resource's active status and folder location.
5. Restores the optional subject only when that subject still exists in the same semester.

This makes historical restore independent from the continued existence of the original active folder row.

## Deletion safety

Active resource deletion uses the resource service for the DB/storage ordering. Archive placement now cascades from the canonical resource row. Deleting a resource removes its Archive placement as well; the application deletes the single Storage object once before deleting the canonical row.

## Security

The `resources` bucket remains private. Academic-resource table access is members-only for reads and Admin/Super Admin for writes, matching the existing production security model.

The folder/archive tables introduced by Migration 026 follow the same policy model:

```text
Claimed student → read
Admin / Super Admin → read + write
Guest → no academic Vault read access
```

The three fixed Lab system folders are protected both by RLS and by database triggers so they cannot be renamed, moved, or deleted through normal admin writes.

## Historical compatibility

The older low-level Storage helpers for `current`/`archive` path moves are retained for backward compatibility with previously uploaded objects and older service consumers. The new Vault archive UI uses logical batch snapshots instead of those physical path moves.

Migration 026 is the forward migration for the folder-first Vault and batch archive architecture. Its repository copy contains a narrow replay-safety guard for an existing archive-state constraint; this preserves the original schema definition. Migration 027 is the follow-up cleanup for legacy Subject → resource-folder automation.


## Upload failure handling

The folder-aware upload path uses `services/core/storagePaths.js` to build a deterministic category/year/semester/folder path. The Admin Resource Manager does not close its upload/edit dialog until the async controller completes successfully. Storage failures are returned as `ServiceResponse` values and shown inline; unexpected controller exceptions are caught and surfaced for retry. If Storage succeeds but the subsequent `resources` insert fails, the controller deletes the just-uploaded object so the failed attempt does not leave an orphaned Storage file.

## 2026-10-08 — Folderless Resources and Independent Archive — Final Recheck

The logical location model now permits `resources.folder_id` to be NULL. `academic_year_id` and `semester_id` are explicit on the resource, with `lab_section_id` used for direct Lab-section resources. New folderless Storage paths use `category/<year>/<semester>/<current|archive>/<file>`; folder-based paths continue to use the existing folder-aware scheme.

Archive is an independent logical destination. `archive_resources` references the canonical `resources` row with cascade-on-delete, while `archive_folder_id` is optional. No Storage object is copied during archive/restore. `lab_section_id` on the Archive row points to the batch-specific archived Lab system folder; `restore_lab_section_id` points to the active/live Lab system folder used when restoring.

Custom Archive folders are logical database records: renaming changes only `archive_folders.name`, while deletion is allowed only after child folders and archive-resource placements have been removed. Fixed Lab archive system folders remain protected. The main Search UI filters by category-specific folders and semester; Subject remains optional resource metadata.

Lab section counts are derived from both folder ancestry and the explicit Lab section field, so a resource stored directly at a semester with no custom folder is still counted under Lab Reports, Quiz Notes, or Lab & Quiz Questions.


### Archive placement safety — 2026-10-08

Archive placement now has two separate identifiers for Lab context:

```text
archive_resources.lab_section_id
    → archived batch's Lab system folder (archive_folders)

archive_resources.restore_lab_section_id
    → live Vault Lab system folder (resource_folders)
```

This separation prevents an Archive UUID from being written back into the live resource location. Migration 032 repairs legacy rows created by earlier independent-Archive revisions.

Archive deletion removes the single canonical Storage object first (when present), then deletes the canonical resource; the archive placement is removed by the cascade and an explicit cleanup safety-net. Missing Storage blobs do not leave an undeletable logical Archive row.

# ChE Vault — Vault Architecture Update Report

**Implementation scope:** Folder-first Vault + historical batch snapshot Archive  
**Migration:** `026_vault_folder_archive_architecture.sql`  
**Status:** Implemented in the repository. Migration 026 defines the live folder-first architecture; the repository cannot independently verify the current live Supabase migration state. Migration 027 is the legacy Subject → resource-folder cleanup for older deployments.

## 1. Objective

The Vault has been upgraded without replacing the existing ChE Vault design language or unrelated application systems.

The target user experience is:

```text
Books / Class Notes / ...
    → Academic Year
    → Semester
    → Custom Folder
    → Resources
```

with the special Lab and Archive behavior described below.

The implementation intentionally separates three concerns:

1. **Academic metadata** — years, semesters, subjects.
2. **Vault navigation** — logical `resource_folders`.
3. **Physical Storage** — stable Supabase Storage objects referenced by `storage_path`.

This separation prevents a folder rename/move from becoming a file-copy operation.

## 2. Final top-level Vault taxonomy

The active database-backed categories are exactly:

```text
Books
Class Notes
Lab
CT Questions
Semester Questions
Provided Copies
Assignment & Others
Suggested Videos
```

Archive is the ninth top-level card, but remains a synthetic UI category backed by `archive_batches`, `archive_folders`, and `archive_resources`.

The historical `Lab Reports` category label is corrected by Migration 026 to the active top-level `Lab` category. `Lab Reports` becomes one of the three fixed Lab system sections.

## 3. Normal navigation

The application now follows:

```text
Category
└── Academic Year
    └── Semester
        └── Folder
            └── Resources
```

Subjects remain available in the academic-management system and as optional resource metadata. They no longer generate automatic Vault folders.

The compatibility portion of Migration 026 creates ordinary folder records from existing subject organization before assigning existing resources to them. This keeps current materials reachable after the architecture change.

## 4. Folder model

Migration 026 adds `resource_folders` with:

```text
id
name
parent_folder_id
category_id
academic_year_id
semester_id
is_system_folder
system_key
created_by
created_at
updated_at
```

The database also enforces:

- non-blank folder names;
- category consistency between parent/child folders;
- academic-year/semester consistency for custom folders;
- system-folder invariants;
- protection against folder cycles;
- protected fixed Lab system folders.

The admin UI supports Create, Rename, Move, and Delete for normal folders and supports nested child folders without creating a new visual language.

## 5. Resource model change

`resources.folder_id` is now the real active Vault location.

`resources.subject_id` is nullable and changes to `ON DELETE SET NULL` so that academic subject management cannot accidentally destroy a resource.

Active resources are required by a database trigger to have a valid folder matching the resource category. If a subject is present, its semester must match the folder semester.

Archived resources may release their live `folder_id` because their historical location is preserved in the archive snapshot.

## 6. Lab behavior

The `Lab` category contains three database-protected system sections:

```text
Lab Reports
Quiz Notes
Lab & Quiz Questions
```

Students cannot modify these sections. Admin UI actions do not expose rename/move/delete controls for them, and database triggers/RLS protect them from alternate write paths.

Inside each section the normal academic/folder hierarchy continues:

```text
Lab
→ fixed section
→ Academic Year
→ Semester
→ Custom Folder
→ Resources
```

## 7. Archive behavior

Archive is now a historical snapshot system.

```text
Archive
└── Batch 25
    ├── Books
    ├── Class Notes
    ├── Lab
    ├── CT Questions
    ├── Semester Questions
    ├── Provided Copies
    ├── Assignment & Others
    └── Suggested Videos
```

Within each category the archived folder structure is preserved, including the three Lab system sections.

### Individual resource archive

The admin resource menu now supports:

```text
Open
Move
Archive
Delete
Edit
```

Archive automatically captures the resource's current category/year/semester/folder context. The admin only chooses the destination Batch.

### Full-semester archive

The admin can archive an entire semester into a selected batch. The operation snapshots the folder hierarchy first and then snapshots every active resource in that semester.

The RPC returns an explicit `nothing_deleted = true` result. The archive operation does not delete live academic rows or physical Storage objects merely to create the historical snapshot.

### Restore

Restore uses the archive snapshot to recreate missing folder hierarchy when necessary. This means deleting an active folder later does not make a historical restore impossible.

## 8. Storage strategy

Existing files are not copied into new locations.

Legacy objects continue using the historical:

```text
<year>/<semester>/<subject>/<current|archive>/<file>
```

New uploads use the folder-aware path builder. The physical path is an implementation detail; the logical `folder_id` is the Vault location.

Move is therefore a metadata operation:

```text
resources.folder_id = destination
```

Archive is a snapshot operation:

```text
archive_folders + archive_resources
```

No duplicate Storage object is required.

## 9. Deletion safety

Because archive snapshots may continue to reference a file after the active resource row is removed, `deleteResourceCompletely()` now checks `archive_resources` before deleting the physical Storage object.

If a snapshot still references the resource, the active database row may be removed without deleting the shared object needed by the historical archive.

## 10. Search and statistics

Resource context/search now understands folder data. The context view is folder-driven rather than transitively dependent on `subject_id`.

Vault statistics are updated to count resources through their current folder context where appropriate.

The existing academic subject counts remain available because Subjects are still an important administrative data set even though they no longer control Vault navigation.

## 10A. Management Center Resource Manager navigation correction

The Admin Resource Manager now has an explicit Year-level rendering branch, so clicking a category's Academic Year card continues to the corresponding Odd/Even Semester cards rather than re-rendering the year grid. The same branch is shared by normal categories and the fixed Lab section context. The resulting active path is fully navigable: `Category → Academic Year → Semester → Folder → Resources`. This was a frontend controller correction only; Migration 026 and the live database were not changed.

## 11. UI preservation

The implementation deliberately reuses the existing:

- typography;
- colors and design tokens;
- cards;
- dialog shells;
- buttons;
- breadcrumbs;
- admin navigation;
- responsive grid behavior;
- resource cards;
- empty states;
- member-access gate.

The new Folder, Move Resource, and Archive Batch dialogs follow the same visual vocabulary instead of introducing a separate dashboard design.

No authentication, role, teacher, student, alumni, gallery, settings, or academic-manager architecture was replaced by this Vault work.

## 12. Security / RLS

Migration 026 adds members-only read access and Admin/Super Admin write access for:

```text
resource_folders
archive_batches
archive_folders
archive_resources
```

The public/anonymous role does not receive academic Vault read access.

The new archive RPCs are Admin-gated. Fixed Lab system folders are additionally protected by database triggers.

The existing private `resources` Storage bucket and academic resource member-only access model remain in place.

## 13. Compatibility and migration safety

Migration 026 is the forward migration for the folder-first Vault. The current repository copy preserves its schema definition and adds only a narrow replay-safety guard around an already-present `resources_archive_state_check` constraint, because some deployment workflows replay the full migration directory.

Compatibility actions include:

- correcting the active `Lab` category label;
- adding `Assignment & Others`;
- creating fixed Lab system folders;
- creating compatibility folders from existing subject organization;
- assigning existing resources to those folders;
- making Subject optional metadata;
- importing legacy archived resources into Batch snapshots;
- retaining the original Storage paths.

## 14. Validation completed in the working tree

The working project was statically checked after the Vault implementation.

Completed checks include:

- JavaScript syntax checks on the changed Vault/admin/service modules;
- UI-node/static controller checks already used during implementation;
- migration structure/manual SQL review;
- repository search for stale subject-folder/archive documentation references;
- documentation refresh for root, database, Storage, admin, and component notes.

The repository contains the PostgreSQL retry corrections for Migration 026 and the follow-up Migration 027 cleanup. Static source checks in this repository do not establish live database migration state or replace live browser/RLS testing.

## 15. Release verification before production

The remaining deployment order is:

1. Browser-smoke-test active resource upload/edit, folder move, individual archive, full-semester archive, restore, and protected deletion.
2. Verify claimed-student read access and anonymous/unclaimed denial in the live UI.
3. Exercise Lab fixed-section navigation and nested-folder navigation on desktop and mobile.
4. Verify the restored Browse by Semester dashboard and Assignment & Others card accent.
5. Deploy the updated frontend to the chosen hosting platform.
6. Repeat desktop, tablet, and mobile regression testing after deployment.

## 16. Migration 026 SQL retry correction

The first distributed copy of Migration 026 contained two `ON CONFLICT` targets that did not match the partial unique indexes they referenced. PostgreSQL correctly returned `42P10: there is no unique or exclusion constraint matching the ON CONFLICT specification`. The current repository copy fixes both conflict targets with the required `WHERE` predicates.

Because Migration 026 is wrapped in a transaction, a failure at that point should roll back the earlier statements from that migration. The corrected full 026 file should therefore be executed as a complete migration rather than attempting to continue from the failed statement.

## 16A. Subject/folder synchronization and migration replay safety

Source inspection confirmed that the current `createSubject()` path inserts only a row in `subjects`; the repository has no frontend Subject -> `createFolder()` call and no versioned SQL migration that creates such a trigger. Older/live deployments may still contain an unmanaged `public.subjects` trigger whose function references `resource_folders`.

Migration 027 removes that legacy trigger while preserving `trg_subjects_updated_at` and all existing folder/resource rows. The Admin Resource Manager also refreshes the academic structure, subjects, and folder catalog before opening Upload Resource, so a newly-created subject appears in the same session.

A duplicate-name safety layer in `createFolder()` reuses an existing case-insensitive folder in the same category/year/semester/parent context and reconciles unique-index races.

The 026 `resources_archive_state_check` statement is additionally guarded with a PostgreSQL catalog lookup. This narrow change addresses the `42710 ... constraint already exists` error seen when a deployment workflow replays the migration directory; it does not change the intended constraint.

## 17. Documentation maintenance rule

For future Vault/database changes:

- never rewrite historical migrations;
- add the next numbered migration;
- update `database/README.md`;
- update `README.md` when the current architecture changes;
- append the implementation details to `DEVELOPMENT_HISTORY.md`;
- keep `services/STORAGE_ARCHITECTURE.md` synchronized with any physical-storage change.


## 17. Assignment & Others category-card accent repair

The `Assignment & Others` category was present in the new taxonomy, but its shared display metadata referenced `--orange` while the global design-token file did not define that token. In the browser this caused the card's accent border, icon chip, and accent-tinted hover treatment to collapse visually, affecting both the Student Vault and Admin Resource Manager because both reuse the same category-card pattern.

The fix adds a dedicated `--orange` token to `styles/tokens.css`. No category-card markup, layout, typography, or interaction logic was replaced. The existing `📚` icon and shared card component remain unchanged.

## 2026-10-05 Navigation Polish Addendum

Restored the original one-level **Previous Page** control next to **Back to Resources**, updated it for folder-first navigation, and applied the same visual treatment to the Admin Resource Manager. Added a shared fixed Home icon for routed pages plus a static About-page equivalent. This pass changes navigation affordances only and leaves Migration 026 and all resource/storage logic unchanged.

### Final navigation refinement — 2026-10-05

The temporary document-level floating Home affordance introduced during the earlier navigation polish has been removed. Existing route/page navigation remains intact, while the Management Center now exposes an explicit Home button in its sidebar. Vault and Admin resource browsing use a single refined button family for **Back to Resources** and **Previous Page**; Previous Page is icon-only with an accessible title/label. The styles are tuned for desktop, tablet, and phone widths without changing resource, database, Storage, permission, or CRUD logic.


## 2026-10-05 — Management Center sidebar final repair

The final navigation polish corrects the shared `.admin-sidebar-back` CSS rule so the Management Center **Home** and **Back to Vault** utility controls are fully contained inside the sidebar, align with the existing navigation gutter, and retain button-like borders, spacing, typography, hover, focus, and touch behavior. The temporary document-level floating Home affordance remains removed. This is a presentation-only repair; Migration 026 and all resource/auth/Storage logic are unchanged.


### Upload reliability hardening — 2026-10-05
The Resource Manager upload dialog now stays open until the Storage + database operation succeeds, reports controller/service failures inline, and supports retry without losing the entered form state. The folder-aware Storage path helper also retains its required slugification regex constants.


## Resource Manager upload repair — 2026-10-05
The final folder-first Vault implementation exposed a path-builder helper regression that prevented new uploads from reaching Supabase Storage. The missing slugification regex constants were restored, path construction is now guarded, and the Resource Manager dialog awaits the async Storage + database operation so failures remain actionable instead of closing the form prematurely.


## 2026-10-05 — Admin Resource Manager Year → Semester navigation repair

The folder-first Admin Resource Manager had a missing renderer for the intermediate
state in which `state.yearId` was set but `state.semesterId` was still empty. A year
click therefore fell through to the category's Year grid, creating the appearance
of a dead click. The controller now explicitly renders the selected year's Semester
cards and then uses the existing semester/folder renderer. Lab uses the same state
transition while preserving its fixed Lab section. No database, Storage, upload,
archive, permission, or resource CRUD logic was changed.

## 2026-10-05 — Final nested folder count rule

Folder counts are a derived presentation value, not a second resource-location model. For any active or archived folder, the displayed total is the number of resources directly assigned to that folder plus all descendants in its folder tree. The folder detail view intentionally continues to render only direct resources.

The implementation is centralized in `utils/folderCounts.js`. Active Vault and Management Center views use it for all folder badges; archive views pass the archive-specific parent/resource field names. `folder.service.js#getFolderResourceCounts()` uses the same helper so the service API cannot drift back to direct-only counts.

Final regression coverage is in `scripts/test/folder_counts.test.mjs`.

## 2026-10-06 — Vault navigation finalization

- Finalized Vault navigation mode separation: an `archiveBatchId` keeps all downstream Archive card navigation inside the historical Archive renderer.
- Restored the shared nested-folder count helper in the Vault.
- Browse by Semester now links directly to Search with the selected semester ID; Search preserves and applies that semester context.

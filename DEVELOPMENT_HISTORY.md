# ChE Vault — Complete Development History
### 2026-10-08 — Final QA testing bundle

- Rechecked archive navigation, search filters, folder-scoped search, Lab resource aggregation, Archive folder rename/delete, and homepage student counting.
- Revalidated all automated regression suites and JavaScript syntax.
- Prepared a QA/realtime testing ZIP that intentionally includes `.env`, `config/supabase.config.local.js`, and embedded `.git/`; environment files remain Git-ignored, while the included repository contains the checked source/documentation snapshot.


This file is the **canonical chronological development record** for the repository. It preserves the real commit SHA, date, Git message, and a human-readable summary of each major change wave. Git remains authoritative for the exact line-by-line patch.

The current `main` history contains **33 commits**, from 2026-06-30 through 2026-10-05.

## 2026-10-08 — Final Archive UI polish and documentation consolidation
- Removed the duplicate Search toolbar from the student Vault Archive page; Archive search remains available through the main Search page and in Management Center for administrators.
- Standardized Archive **Back to Resources / Back to Archive / Previous** controls and responsive behavior.
- Replaced the Archive upload dialog's native file input with a styled drag-and-drop zone to eliminate browser-native white UI artifacts.
- Consolidated one-off root-level feature reports into the single final verification report: `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md`.
- Re-ran the automated suite and JavaScript syntax checks successfully.
- Removed the remaining duplicate **Back to Resources** from the Archive category detail while keeping the three Archive controls in one aligned row.
- Replaced the Management Center Archive back button with the normal routed link so it reliably returns to Resource Manager.
- Reworked Search from Subject/File Type filters to **Category + Folder + Semester + Sort**, with folder options scoped to the selected category.
- Corrected Lab section counts for folderless direct semester uploads by counting `lab_section_id` for the three fixed Lab sections in both live and archived trees.
- Added rename/delete controls for custom Archive folders; system Lab archive folders remain immutable and folder deletion is empty-only.
- Aligned the homepage student total with Management Center by counting official students from inactive batches as well.

## Chronological development record

### 2026-10-06 — fix: rebuild Archive context resolution and batch loading
- **Root cause:** Archive year/semester navigation was missing historical context, and the first fallback implementation discarded `sourceFolders`/`subjectContexts` while caching the tree. Management batch navigation also had an avoidable selected-batch refetch and weak loading/error behavior.
- **Frontend:** `utils/archiveNavigation.js` is now the single Archive context/count source of truth. It resolves snapshot → source-folder → subject fallback context, infers missing parent context only when descendant resources are unambiguous, aggregates folder counts recursively, and preserves direct-only resource listing. Vault/Admin caches now retain the full enriched tree.
- **Management Center:** Archive batch navigation immediately shows loading, reuses the already-loaded batch row, deduplicates in-flight tree requests, and surfaces tree failures with Retry.
- **Database:** Migration 028 repairs ancestor context; Migration 029 repairs surviving source-folder/subject fallback cases; Migration 030 persists historical year/semester/Lab context directly on archive resource snapshots without deleting data.
- **Verification:** Added/updated Archive regression coverage; `npm run test:all` and full JavaScript syntax checks pass.
- **Documentation:** Synchronized README, database, admin, storage architecture, and Archive implementation notes.

### 01. TASK-000 Initial ChE Vault

- **Commit:** `81e0b48`
- **Date:** 2026-06-30
- **Scope:** 78 files changed, 13081 insertions(+)
- **Change:** Initial repository/application foundation; admin entry points, shared components, configuration, layouts, service layer, base pages, initial database migrations 003–006, and Storage architecture documentation.
- **Migration(s):** `database/migrations/003_academic_structure.sql`, `database/migrations/004_subjects_refinement.sql`, `database/migrations/005_resource_architecture.sql`, `database/migrations/006_storage_architecture.sql`

### 02. Complete Academic Manager module

- **Commit:** `5a3e448`
- **Date:** 2026-07-12
- **Scope:** 9 files changed, 2576 insertions(+), 6 deletions(-)
- **Change:** Completed Academic Manager CRUD for academic years, semesters, and subjects with create/edit/delete dialogs and Admin panels.

### 03. Stabilize admin dashboard and academic management

- **Commit:** `4fc7803`
- **Date:** 2026-07-14
- **Scope:** 15 files changed, 2880 insertions(+), 34 deletions(-)
- **Change:** Stabilized Admin dashboard and academic management; added the first full Resource Manager, upload UI, resource model/service plumbing, and resource empty states.

### 04. Complete Milestone 2: Stable SPA frontend and navigation

- **Commit:** `91cfab8`
- **Date:** 2026-07-19
- **Scope:** 32 files changed, 4567 insertions(+), 140 deletions(-)
- **Change:** Completed the stable SPA frontend/navigation milestone; added shared shell/empty-state pieces, Vault and Search UI foundations, centralized routing/history behavior, public About/Search/Vault pages, and local development-auth bypass plumbing.

### 05. Milestone 3.2: Authentication, RLS, routing and permission system

- **Commit:** `05eb1f4`
- **Date:** 2026-07-22
- **Scope:** 33 files changed, 2753 insertions(+), 137 deletions(-)
- **Change:** Implemented Supabase authentication flows, formal Student/Admin/Super Admin roles and permissions, route guards, profile creation/role synchronization, executable `is_admin()`, local config generation, and auth functional-test scaffolding.
- **Migration(s):** `database/migrations/003_academic_structure.sql`, `database/migrations/007_profiles_and_role_sync.sql`

### 06. feat: complete archive and restore system

- **Commit:** `321a0f9`
- **Date:** 2026-07-29
- **Scope:** 39 files changed, 4182 insertions(+), 1688 deletions(-)
- **Change:** Completed archive/restore; added Archive Manager, archive-year handling, resource/search/stats service rework, config consolidation, FTS, Vault stats RPC, and the 011/012 RLS repair migrations.
- **Migration(s):** `database/migrations/008_config_consolidation.sql`, `database/migrations/009_search_fts.sql`, `database/migrations/010_vault_stats_rpc.sql`, `database/migrations/011_storage_rls_repair.sql`, `database/migrations/012_resources_rls_repair.sql`

### 07. feat: complete user management phase 1

- **Commit:** `d3bb724`
- **Date:** 2026-07-29
- **Scope:** 3 files changed, 648 insertions(+), 7 deletions(-)
- **Change:** Added User Management phase 1 with the Admin users page and UsersList component.

### 08. feat: implement settings page phase 1

- **Commit:** `855bdcc`
- **Date:** 2026-07-30
- **Scope:** 2 files changed, 444 insertions(+), 7 deletions(-)
- **Change:** Added Admin Settings phase 1 UI.

### 09. feat(auth): add account page and fix signup trigger schema drift

- **Commit:** `b1e4b18`
- **Date:** 2026-07-30
- **Scope:** 5 files changed, 520 insertions(+), 7 deletions(-)
- **Change:** Added the authenticated Account page and fixed signup-trigger/profile schema alignment.

### 10. Sprint 2 Phase 1: Add batch and student directory schema

- **Commit:** `6629e20`
- **Date:** 2026-08-01
- **Scope:** 1 file changed, 299 insertions(+), 673 deletions(-)
- **Change:** Reworked project documentation around the Sprint 2 Student Directory work.

### 11. feat(database): add batch and student directory schema

- **Commit:** `542c97e`
- **Date:** 2026-08-01
- **Scope:** 1 file changed, 265 insertions(+)
- **Change:** Added migration 013 for batches and official students, including constraints, indexes, RLS, and the claimed-profile relationship.
- **Migration(s):** `database/migrations/013_batch_and_student_directory.sql`

### 12. Sprint 2 Phase 2: Public Student Directory

- **Commit:** `7f4f8f7`
- **Date:** 2026-08-02
- **Scope:** 12 files changed, 1406 insertions(+), 19 deletions(-)
- **Change:** Added the public Student Directory route/page, student cards, toolbar/filtering, avatar handling, and student service methods.

### 13. feat(students): add admin student manager

- **Commit:** `400e853`
- **Date:** 2026-08-03
- **Scope:** 14 files changed, 3149 insertions(+), 11 deletions(-)
- **Change:** Added Admin Student Manager, batch/student CRUD dialogs and panels, route wiring, and expanded student services.

### 14. fix(account): correct student directory link

- **Commit:** `4c6f608`
- **Date:** 2026-08-15
- **Scope:** 11 files changed, 1108 insertions(+), 28 deletions(-)
- **Change:** Fixed Account-to-Directory navigation and introduced the initial direct profile-claim workflow via migration 014 plus claim confirmation/removal UI.
- **Migration(s):** `database/migrations/014_student_profile_claiming.sql`

### 15. feat(gallery): add department gallery foundation

- **Commit:** `538493b`
- **Date:** 2026-08-16
- **Scope:** 3 files changed, 461 insertions(+)
- **Change:** Added migration 015 and the database/Storage foundation for the Department Gallery.
- **Migration(s):** `database/migrations/015_department_gallery.sql`

### 16. feat(gallery): add public department gallery

- **Commit:** `0003ee1`
- **Date:** 2026-08-17
- **Scope:** 11 files changed, 1614 insertions(+)
- **Change:** Added the public Department Gallery route, gallery cards/media grid/lightbox/overlay components, service layer, and responsive styling.

### 17. feat(gallery): complete gallery implementation

- **Commit:** `6c23c4b`
- **Date:** 2026-08-24
- **Scope:** 17 files changed, 3873 insertions(+), 28 deletions(-)
- **Change:** Completed the Gallery implementation with Admin memory/media management, upload/link dialogs, detail views, Storage integration, and Admin styling.

### 18. feat(vault,settings): wire resource library to real data, persist admin settings

- **Commit:** `27ade88`
- **Date:** 2026-09-04
- **Scope:** 14 files changed, 1207 insertions(+), 709 deletions(-)
- **Change:** Wired the Resource Library to real Supabase data, removed obsolete mock resource services, fixed archived-resource visibility, and added persistent Admin Settings/branding through migration 016.
- **Migration(s):** `database/migrations/016_app_settings.sql`

### 19. complete resource library and settings

- **Commit:** `86e6de8`
- **Date:** 2026-09-05
- **Scope:** 2 files changed, 628 insertions(+)
- **Change:** Finalized/restored the Resource Library and Resource Manager service modules following the real-data integration cleanup.

### 20. feat(ui-polish): homepage real-data wiring, Vault interior polish, Teacher Directory, admin control consistency

- **Commit:** `2523ee2`
- **Date:** 2026-09-10
- **Scope:** 21 files changed, 2588 insertions(+), 897 deletions(-)
- **Change:** Wired homepage sections to real data; added reduced-motion Vault visual polish and Academic Dashboard navigation; introduced migration 017 and the public/Admin Teacher Directory; standardized Admin controls.
- **Migration(s):** `database/migrations/017_department_teachers.sql`

### 21. feat(prelaunch): add profile photos and finalize about

- **Commit:** `36d5606`
- **Date:** 2026-09-12
- **Scope:** 14 files changed, 1743 insertions(+), 68 deletions(-)
- **Change:** Added real student and teacher photo uploads, migration 018, dedicated photo Storage infrastructure, About-page finalization, and responsive/accessibility/reduced-motion polish.
- **Migration(s):** `database/migrations/018_student_and_teacher_photo_uploads.sql`

### 22. fix(prelaunch): complete student manager photos and admin controls

- **Commit:** `fc6c177`
- **Date:** 2026-09-12
- **Scope:** 9 files changed, 771 insertions(+), 117 deletions(-)
- **Change:** Replaced the Admin Student Manager Avatar URL field with staged photo upload/preview/replace/remove controls using the existing student-avatars bucket.

### 23. fix(prelaunch): make academic resources members-only (claimed student or admin)

- **Commit:** `0c12903`
- **Date:** 2026-09-14
- **Scope:** 12 files changed, 794 insertions(+), 46 deletions(-)
- **Change:** Closed the academic-resource exposure gap with migration 019: claimed-student/Admin access only, private resources bucket, matching row/object policies, and corresponding Vault/Search UI/service changes.
- **Migration(s):** `database/migrations/019_academic_resources_members_only.sql`

### 24. fix(prelaunch): claim-request route 404, admin access UX, admin-approved claiming

- **Commit:** `72249f7`
- **Date:** 2026-09-18
- **Scope:** 24 files changed, 1907 insertions(+), 178 deletions(-)
- **Change:** Fixed the broken Claim Profile route, added Admin claim-request approval/rejection UI, migration 020, guarded approval RPCs, and improved restricted/Admin access UX.
- **Migration(s):** `database/migrations/020_student_profile_claim_requests.sql`

### 25. feat(prelaunch): add admin-approved student profile onboarding

- **Commit:** `b6b2ee9`
- **Date:** 2026-09-19
- **Scope:** 14 files changed, 2380 insertions(+), 522 deletions(-)
- **Change:** Added the migration 021 student-submitted profile onboarding model plus student request/status UI and updates across Account, Student Directory, Admin Student Manager, and Vault access.
- **Migration(s):** `database/migrations/021_student_profile_requests.sql`

### 26. fix(prelaunch): harden profile approval — claim-only matches, server-derived identity

- **Commit:** `a2882fe`
- **Date:** 2026-09-19
- **Scope:** 5 files changed, 240 insertions(+), 37 deletions(-)
- **Change:** Hardened final approval: existing official student rows cannot be overwritten by applicant data, new-record creation is isolated, and email is derived from the authenticated identity.
- **Migration(s):** `database/migrations/021_student_profile_requests.sql`

### 27. Complete pre-launch updates, semester display, and documentation

- **Commit:** `725b091`
- **Date:** 2026-09-26
- **Change:** Integrated the external-resource/profile improvements, standardized the four-year/eight-semester display labels, and updated the project/database documentation. Added Migrations 022 and 023.
- **Migration(s):** `database/migrations/022_folder_nav_external_url_hod.sql`, `database/migrations/023_student_request_nickname_bio.sql`

### 28. Configure Supabase for Vercel deployment

- **Commit:** `3726ddf`
- **Date:** 2026-09-26
- **Change:** Updated the Supabase frontend configuration for the planned Vercel deployment path.

### 29. Add Alumni and navigation enhancements

- **Commit:** `b254b41`
- **Date:** 2026-09-30
- **Change:** Added the public Alumni Directory, Admin Alumni Manager, alumni profile/photo UI, migration 024, and related navigation/state enhancements.
- **Migration(s):** `database/migrations/024_alumni_directory.sql`

### 30. Remove the historical resource upload size ceiling

- **Commit:** `b6e64c9`
- **Date:** 2026-10-05
- **Change:** Removed the historical application/database 25 MB resource-size ceiling so Supabase Storage configuration is authoritative for the maximum object size.
- **Migration(s):** `database/migrations/025_resource_file_size_storage_authority.sql`

### 31. Finalize Vault architecture and navigation for launch

- **Commit:** `390aab5`
- **Date:** 2026-10-05
- **Change:** Implemented the folder-first Vault, batch-snapshot Archive, fixed Lab system sections, folder-aware resource location/storage behavior, and the corresponding service/UI/documentation updates.
- **Migration(s):** `database/migrations/026_vault_folder_archive_architecture.sql`

### 32. Fix Management Resource Manager navigation

- **Commit:** `d45d04e`
- **Date:** 2026-10-05
- **Change:** Added the missing Academic Year → Semester transition in the Admin Resource Manager so year selection no longer falls back to the year grid.

### 33. Fix Management Resource Manager upload and navigation

- **Commit:** `6957408`
- **Date:** 2026-10-05
- **Change:** Hardened folder-aware resource uploads, restored missing Storage path-builder dependencies, made the upload/edit dialog await completion, added inline failure/retry behavior, and completed the final Resource Manager navigation/sidebar polish.

## Subsystem evolution

### Academic structure

```text
Foundation → Academic Manager → stabilized Admin CRUD
```
Academic years, semesters, and subjects were established first. The current Admin Academic page exposes the four-year/eight-semester structure and real Subject CRUD; Year/Semester presentation remains configuration-backed in the current controller.

### Authentication and authorization

```text
Authentication → profiles/role sync → route guards → Admin/Super Admin permissions → hardened onboarding
```
The final trusted role is `auth.users.raw_app_meta_data.role`, with `profiles.role` kept synchronized. The role hierarchy is Student → Admin → Super Admin.

### Resource/Vault system

```text
Resource schema → Storage → search/stats → archive/restore → real Supabase data → members-only security
```
The resource system moved from schema and UI foundations to real Supabase data and finally to protected row/object access.

### Student Directory

```text
Batch schema → public directory → Admin Manager → self-claim → Admin approval → self-submitted onboarding → security hardening
```
Migration 014 is the historical direct-claim stage; 020 introduced Admin review; 021 is the current student-submitted onboarding model.

### Gallery

```text
Database/Storage foundation → public Gallery → complete Admin Gallery Manager
```

### Teacher Directory

```text
Teacher database → public directory → Admin manager → Storage-backed photos
```

### Settings and branding

```text
Settings UI → persistent app_settings → branding bucket → real load/save/upload
```

### Profile photos

Student photo self-service and Admin photo management were added alongside teacher photo upload and dedicated Storage policies.

### UI/navigation

Centralized route definitions, stable SPA navigation/history handling, real-data Home/Vault wiring, reduced-motion visuals, responsive styling, and accessibility polish were added progressively across the project.

## Current feature state

| Area | Current state |
|---|---|
| Home / About | Implemented |
| Vault / Search | Implemented and backed by Supabase data |
| Academic Manager | Implemented |
| Resource Manager / Archive | Implemented |
| Authentication | Implemented |
| Roles / RLS | Implemented; Student/Admin/Super Admin |
| Student Directory | Implemented |
| Student onboarding | Admin-approved, student-submitted, hardened |
| Teacher Directory | Implemented |
| Gallery | Implemented |
| Settings / branding | Implemented |
| Profile photos | Implemented |
| Academic resource access | Members-only for claimed students; Admin/Super Admin |

## Current database wave

`003` through `030` are present in `database/migrations/`. Migration 026 defines the folder-first schema and batch Archive, Migration 027 removes legacy Subject → resource-folder automation, Migration 028 repairs incomplete Archive snapshot context, Migration 029 repairs remaining source-folder/subject fallback cases, and Migration 030 persists historical resource context for stable navigation. The repository cannot independently establish the live Supabase migration state; verify the live database directly. See `database/README.md` for the current schema and migration roles.

## Documentation maintenance rule

For every future development wave:

1. Add a new SQL migration for a database change instead of rewriting old applied migrations.
2. Update `database/README.md` with the new migration and current access/schema behavior.
3. Add the feature/fix to this history.
4. Keep Git history as the exact technical record.



## Current release-candidate snapshot — 2026-10-05

The repository is now at the post-026 folder-first Vault architecture with the following current feature state:

| Area | Current state |
|---|---|
| Home / About | Implemented |
| Vault / Search | Implemented; Vault uses folder-first navigation |
| Academic Structure | Implemented; Years/Semesters are configuration-backed presentation, Subjects are DB-backed CRUD |
| Resource Manager / Archive | Implemented; upload/edit/move/archive/restore/delete |
| Authentication | Implemented |
| Roles / RLS | Implemented; Student/Admin/Super Admin |
| Student Directory | Implemented; public read |
| Student onboarding | Admin-approved, student-submitted, hardened |
| Teacher Directory | Implemented; public read; Storage-backed photos |
| Alumni Directory | Implemented; public read for active records; Admin Manager |
| Gallery | Implemented; public read + Admin Manager |
| Settings / branding | Implemented |
| Profile photos | Implemented for students, teachers, and alumni with dedicated buckets |
| Academic resource access | Members-only for claimed students; Admin/Super Admin |
| Navigation polish | Back to Resources + Previous Page; responsive Management Center sidebar utilities |
| Resource upload reliability | Dialog remains open until Storage + database success; failures remain retryable |

### Live verification status

The repository's current migration set reaches Migration 030. No outstanding Migration 023 schema warning is carried forward in the current documentation. Live Supabase synchronization remains a deployment-state check rather than something the repository can prove by itself. Archive and nested-folder regression tests are now included in the local test suite.

### Documentation maintenance rule

For every future development wave:

1. Add a new SQL migration for a database change instead of rewriting an applied migration.
2. Update `database/README.md` with the new migration and current access/schema behavior.
3. Add the feature/fix to this history after the actual Git commit exists.
4. Update `README.md` and the relevant subsystem README/report when current behavior changes.
5. Keep Git history as the exact technical record.

## 2026-10-05 — Folder create duplicate-submit repair

Fixed the Management Center Resource Manager folder-creation flow so one dialog submission cannot trigger multiple create requests. `FolderDialog` now locks the confirm action immediately, and the admin in-memory folder catalog upserts newly returned folders by ID. No database schema, Storage, or navigation behavior was changed.


## 2026-10-05 — Subject/folder synchronization repair

Aligned the Management Center upload flow with the folder-first Vault architecture after tracing duplicate same-name folders to legacy Subject → `resource_folders` automation plus stale subject data in the upload dialog. Added Migration 027 to remove unmanaged subject-folder triggers on older deployments, refreshed the academic structure and subjects immediately before opening Upload Resource, and made `createFolder()` reuse an existing matching folder instead of inserting a duplicate. Existing folder rows are preserved for manual audit; no resource data is deleted by the migration.

## Unreleased — 2026-10-05 — Subject/folder synchronization + migration replay safety

Prepared a follow-up repository patch for the Subject → folder duplication workflow. Source inspection confirmed that the current `createSubject()` implementation does not create folders; the duplicate workflow can persist in older/live deployments because of unmanaged database-side Subject → `resource_folders` automation. Migration 027 removes only that legacy trigger class while preserving the normal `trg_subjects_updated_at` trigger and existing data.

The Admin Resource Manager now refreshes the academic structure, subjects, and folder catalog immediately before Upload Resource opens. `createFolder()` reuses an existing same-context, case-insensitive folder and reconciles unique-index races. The upload dialog remains protected by the existing submit lock and controller-owned folder catalog.

Migration 026 now guards the `resources_archive_state_check` addition with `pg_constraint` so an already-present constraint does not block a migration-directory replay at the exact `42710` error previously encountered. The intended constraint is unchanged.

Documentation was updated in the root README, database README, Vault architecture report, and Subject/Folder synchronization report. This entry is intentionally marked **Unreleased** until the user reviews and commits the patch.

## Unreleased — 2026-10-05 — Nested folder count regression correction

The Subject/folder synchronization wave had unintentionally reintroduced direct-resource-only folder counts in the Admin Resource Manager and student Vault. That is why a parent such as `Economis` could display `0` even when its child folders contained resources.

The final correction restores a single shared hierarchical counting implementation in `utils/folderCounts.js` and wires it into all active folder badges in the student Vault and Management Center. The same recursive rule is applied to Lab system sections. Archive folder badges in both the student Vault and Management Center now use the generic helper with their snapshot-specific `archive_folder_id` / `parent_archive_folder_id` fields. The resource grid itself remains direct-resource-only, so opening a folder does not unexpectedly duplicate descendant resources into the current view.

The exported `folder.service.js#getFolderResourceCounts()` API now uses the same shared implementation, preventing future callers from silently reverting to direct-only counts. A dedicated `scripts/test/folder_counts.test.mjs` regression test covers one-level, multi-level, independent-branch, cycle-safe, and archive-field scenarios.

This entry remains **Unreleased** until the user reviews and commits the working-tree patch.

## 2026-10-06 — Vault navigation finalization

- Finalized Vault navigation mode separation: an `archiveBatchId` keeps all downstream Archive card navigation inside the historical Archive renderer.
- Restored the shared nested-folder count helper in the Vault.
- Browse by Semester now links directly to Search with the selected semester ID; Search preserves and applies that semester context.


### 2026-10-06 — Vault category/archive navigation regression repair
- **Root cause:** the Vault lost its `buildFolderResourceCounts()` import while the renderer still called it; Archive descendant states retained `archiveBatchId` but the top-level dispatcher routed them back into the live category renderer.
- **Fix:** restored the shared count-helper import and made `archiveBatchId` the highest-priority Vault render mode. Archive category/year/semester/folder cards now remain inside the historical renderer for the entire batch.
- **Semester navigation:** Browse by Semester links now open Search with the real semester ID. Search applies and preserves that semester filter.
- **Regression coverage:** added `scripts/test/vault_navigation.test.mjs` and included it in `npm run test:all`.
- **Status:** Unreleased; this is a working-tree fix awaiting user review/commit.


### 2026-10-06 — final Vault card and semester navigation repair
- **Normal category regression:** restored the `buildFolderResourceCounts()` import required by the live category renderer; without it, clicking a category caused an asynchronous render exception and appeared to do nothing.
- **Archive regression:** made `archiveBatchId` the highest-priority Vault render-mode discriminator so Archive category/year/semester/folder cards cannot fall through to live category rendering.
- **Resilience:** added a Vault render-level error/retry panel and per-resource URL-signing guards so navigation does not silently appear frozen after an async failure.
- **Semester navigation:** Vault semester cards now link to Search with the real semester ID; Search applies and preserves that semester scope.
- **Regression coverage:** `scripts/test/vault_navigation.test.mjs` is part of `npm run test:all`.
- **Status:** Unreleased; this working-tree repair awaits review/commit.

## 2026-10-08 — Resource Location + Independent Archive Architecture

- Made custom folders optional for active resources; direct semester-level resources are now supported.
- Added explicit academic year/semester resource location fields so folderless resources remain fully addressable.
- Kept Lab's three fixed sections while allowing user-created folders beneath each section.
- Reworked Archive semantics around canonical `resources` rows plus independent `archive_resources` placement records.
- Added archive deletion, direct Archive uploads, independent Archive folders, folder-level archiving, and destination-aware restore behavior.
- Removed the old ghost-snapshot behavior where an Archive entry could remain openable after restore or deletion of its source resource.
- Added Archive search and included archived resources in public resource totals.
- Preserved the existing ChE-Vault UI language and responsive layout.
- Added `database/migrations/031_resource_locations_independent_archive.sql` as the live database deployment step.

## 2026-10-08 — Final Resource/Archive Architecture Recheck
- Rechecked the requested 9-card Vault model, optional active folders, fixed Lab sections, independent Archive folders, direct Archive uploads, restore/delete semantics, Archive search, public counts, and UI-preservation requirements.
- Confirmed Migration 031 and all associated frontend/service changes are present.
- Re-ran the full automated test suite and JavaScript syntax checks successfully.
- Repaired the release package's embedded Git metadata by retaining the healthy `.git` from the latest user project upload.
- Added `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md` as the final release verification report.

## 2026-10-08 — Final Resource / Archive Recheck and Hardening

- Audited the uploaded release candidate against the requested Archive, folder, Lab, navigation, search, and homepage-count behavior.
- Fixed an Archive-row identity mismatch in the Management Center: Delete now targets `archive_resources.id`, not a canonical/source resource ID accidentally substituted by the UI mapper.
- Hardened `getArchiveResources()` / Archive search against legacy orphaned archive rows whose canonical resource no longer exists.
- Made Archive deletion idempotent against an already-missing Storage object and added explicit archive-placement cleanup after canonical deletion.
- Made active Folder selection genuinely optional; admins can select “No folder — place directly here” even when folders exist.
- Kept the three fixed Lab sections while allowing nested custom folders beneath them down to the semester/resource level.
- Added independent direct Archive upload from a Batch root and retained independent Archive folder creation/upload within category/year/semester/folder contexts.
- Added Back to Resources navigation throughout Archive depth in both Vault and Management Center.
- Fixed homepage count semantics: archived resources are included; folderless resources are included in semester counts; the homepage no longer shows an RLS-limited fallback such as 22 when its public aggregate count RPC is unavailable.
- Added Migration 032 to repair Lab archive/live section ID mapping and harden whole-folder Archive placement.
- Added the versioned `get_public_resource_counts_v2()` RPC so stale pre-031 public-count definitions cannot silently feed the homepage.
- Regression suite: `npm run test:all` PASS; JavaScript syntax check: 132 files / 0 failures; `git diff --check` PASS.
- Live Supabase state remains unverified from this source-only environment; deployment must apply/verify Migrations 031 and 032 before release.

## 2026-10-08 — Realtime-test fixes: Search blank screen, Archive navigation, authoritative student count

- **Search blank screen — root cause found by running the page.** `getFilterState('search')` returns `null` on a fresh session; `SearchPage.mount()` dereferenced it (`savedState.search`) after `removeChildren(container)` and before the shell was attached, so every first visit threw a `TypeError` and left `library-app` empty. Wrapping the Supabase calls alone would not have fixed it, because the throw happens before any of them.
- **Search fix.** `restoreSearchState()` is null-safe and validates every field; the shell (header, hub navigation, “Loading search…”) is attached before the first `await`; the rest of `mount()` runs inside one boundary that ends in **Search could not be loaded.** plus a **Reload Search** button (a full page reload, which also recovers from a CDN/module import the browser cached as failed). `mount()` never rejects. Auth, the membership check, categories/folders/academic structure and the resource fetch all fail loudly (rejection or `success: false`) instead of rendering “Showing 0 of 0”; a failed membership check no longer masquerades as “not a member”; a failed signed URL degrades only that card; a malformed resource row is skipped instead of aborting the grid.
- **Vault “Search” button.** Verified through the real router: Vault → Search → Dashboard swaps client-side with no hard-navigation fallback, and a Search failure during the swap shows the error state instead of triggering a reload loop.
- **Archive navigation.** Previous is now shown at the Archive category level (it returns to the batch) and keeps climbing one level at a time; Back to Resources and Back to Archive behaviour is unchanged and now covered by tests.
- **Archive → Lab reset.** Running the page showed the Vault's `go()` already rebuilt state from the defaults, so no inheritance reproduced; the guarantee is now explicit and tested: all Archive transitions use `createArchiveBatchRootState()` / `createArchiveCategoryEntryState()`.
- **Student count.** Added `getStudentCount()` (exact `students.id` head-count; `ok(null)` when Supabase is not configured; `fail(...)` on error). The homepage no longer fetches the full student list to count it, and the Management Center **Total Students** card uses the same call (falling back to its loaded rows if the call fails).
- **Management Center Archive.** Removed the “Search archived resources without walking the batch hierarchy” line; hardened the Search Archive button so a rejected/failed search or a results-render error always produces a visible message, and the button is disabled while a search runs.
- **Tests.** New `scripts/test/search_navigation.test.mjs` (16 checks) and `scripts/test/support/appHarness.mjs` (fake DOM + project mirror; never copies `.env` or the local Supabase config). `vault_navigation` gained 8 Archive behaviour checks, `resource_archive_architecture` gained 8 (student count, Management Center, Search Archive). Two stale source-text assertions were updated for the new wiring. Against the pre-fix code the new tests fail (14/16 Search, 4/8 Vault, 7/8 architecture); a jsdom cross-check of the fixed code agrees.
- **Verification.** `npm run test:all` PASS (5 suites); JavaScript syntax check 139 JS/MJS files / 0 failures; `git diff --check` PASS. Live Supabase state remains unverified from this source-only environment.
- **Documentation:** README.md, this file, `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md` and the services barrel doc comment updated.

## 2026-10-08 — Vault Archive hub: helper line removed

- Removed the “Browse historical resources by Batch.” line that sat opposite the *Archive* heading on the Vault Archive hub (`pages/vault/VaultPage.js`). Nothing else on that screen changed: the rendered Archive hub differs from the previous build only by that one paragraph.
- Added a regression check to `scripts/test/vault_navigation.test.mjs` (now 9 Archive behaviour checks): the source no longer contains the line, the hub header holds only the heading, and the batch cards and Back to Resources button are unchanged.
- Documentation updated: README.md, this file and `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md`.

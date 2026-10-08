# ChE Vault

ChE Vault is a Chemical Engineering academic resource and department information platform for RUET. This repository contains the current release-candidate application, its Supabase database migrations, and the project documentation/history.
## Nested folder resource counts

Folder count badges are hierarchical: a folder counts resources directly inside it plus resources in every descendant folder, at any depth. The actual folder view remains direct-resource-only so opening a folder still shows only that folder's own resources and its child folders. Active Vault, Management Center, and Archive folder badges use the shared `utils/folderCounts.js` implementation.

A regression test is available at `scripts/test/folder_counts.test.mjs` and can be run with `npm run test:folder-counts`. It covers direct resources, one-level and deep descendants, independent branches, cycle safety, and archive folder-field handling.


## Current status

**Release-candidate state — The repository contains the folder-first Migration 026 and the Migration 027 legacy Subject → resource-folder cleanup; live Supabase migration state must be verified separately. Core application features implemented; production deployment/smoke testing remains.**

Current capabilities include:

- Public Home, About, Student Directory, Teacher Directory, Alumni Directory, Department Gallery, Vault, and Search
- Supabase-backed academic Resource Vault
- Resource search and Vault statistics
- Academic Structure UI for the four-year/eight-semester programme plus database-backed Subject management
- Resource upload, editing, logical moving, batch archiving, snapshot restore, and deletion
- Folder-first Vault navigation with optional Subject metadata
- Eight database-backed top-level categories plus synthetic Archive: Books, Class Notes, Lab, CT Questions, Semester Questions, Provided Copies, Assignment & Others, Suggested Videos
- Sign up, sign in, forgot-password, and reset-password flows
- Student, Admin, and Super Admin authorization
- Supabase Auth metadata + `profiles` role synchronization
- Student batches and official Student Directory records
- Admin Student Manager and Admin-reviewed student profile onboarding
- Student profile photo upload and Admin photo management
- Public Teacher Directory and Admin Teacher Manager
- Storage-backed Teacher photos
- Public Alumni Directory and Admin Alumni Manager
- Alumni profiles, search/filtering, profile photos, and Admin CRUD
- Public Department Gallery and Admin Gallery Manager
- Persistent Admin Settings and public branding
- Members-only academic-resource access
- Lab system sections: Lab Reports, Quiz Notes, and Lab & Quiz Questions
- Historical Archive batches that preserve Vault organization without duplicating Storage objects
- Database RLS and Storage-policy hardening

> **Academic Structure note:** Academic Years and Semesters are currently presentation/configuration-backed in `pages/admin/AdminAcademicPage.js`; Subjects use real Supabase CRUD. The four-year/eight-semester database structure itself remains live and authoritative.

## Current route map

Public:

```text
/
/vault
/search
/about
/students
/teachers
/alumni
/gallery
/login
/signup
/forgot-password
/reset-password
```

Authenticated:

```text
/account
```

Admin-or-above:

```text
/admin
/admin/academic
/admin/resources
/admin/archive
/admin/users
/admin/students
/admin/gallery
/admin/teachers
/admin/alumni
/admin/settings
```

`config/routes.config.js` is the route source of truth.

## Public directory visibility

The department directories for **Students, Teachers, and active Alumni** are intentionally readable by guests/unauthenticated visitors. Public read access does not grant public modification rights.

Administrative write operations remain protected by the role system and database RLS:

```text
Guest / Student
  ↓
View public directory information

Admin / Super Admin
  ↓
Create / Edit / Delete managed directory records
```

## Authorization

Trusted role:

```text
auth.users.raw_app_meta_data.role
```

Roles:

```text
student
admin
super_admin
```

Role levels:

```text
Student     0
Admin       1
Super Admin 2
```

`public.profiles.role` is the synchronized, queryable copy. Route guards and database RLS use the trusted Auth metadata.

Super Admin includes all Admin permissions plus role-management capabilities.

## Current student onboarding flow

The final model is Admin-approved, student-submitted profile onboarding:

```text
Student signs in
      ↓
Submits profile information
      ↓
Pending request
      ↓
Admin / Super Admin reviews
      ↓
Approve
      ↓
Create official student row OR link matching batch+roll row
      ↓
Claim account
      ↓
Member-only resource access
```

Applicant data cannot overwrite an existing official student record. Applicant email is derived from the authenticated identity.

## Storage

Dedicated Supabase Storage buckets:

| Bucket | Purpose |
|---|---|
| `resources` | Academic resource files |
| `gallery` | Gallery media |
| `branding` | Department logo/banner |
| `student-avatars` | Student profile photos |
| `teacher-photos` | Teacher photos |
| `alumni-photos` | Alumni profile photos |

The academic `resources` bucket is private. Claimed students can read academic resources; Admin/Super Admin users can manage them.

## Semester display convention

The programme remains four academic years with two semesters per year (eight database semester records). UI labels are presentation-only:

| Stored global semester number | Display label |
|---:|---|
| 1 | 1st Year Odd Semester |
| 2 | 1st Year Even Semester |
| 3 | 2nd Year Odd Semester |
| 4 | 2nd Year Even Semester |
| 5 | 3rd Year Odd Semester |
| 6 | 3rd Year Even Semester |
| 7 | 4th Year Odd Semester |
| 8 | 4th Year Even Semester |

Within a year card in the Vault, the two choices are shown as **Odd Semester** and **Even Semester**. This does not change database IDs, semester numbers/types, relationships, or routes.

## Navigation and directory UX

The current navigation includes:

- Semesters
- Students
- Teachers
- Alumni
- Gallery
- About
- My Account

On desktop these appear in the primary navigation. On tablet/mobile the same destinations are available through the responsive menu.

Within the Resource Vault, nested navigation uses:

- **Previous Page** — move up exactly one level in the current hierarchy
- **Back to Resources** — return directly to the Resource Library hub

The active Vault hierarchy is:

```text
Category
  → Academic Year
  → Semester
  → [optional Folder]
  → Resources
```

The Admin Resource Manager follows the same hierarchy, including the explicit **Academic Year → Semester** step. Lab inserts its three fixed system sections before the same Year → Semester → Folder → Resource sequence.

The Management Center keeps its sidebar architecture. Its utility area contains button-style **Home** and **Back to Vault** controls; there is no floating/global Home overlay.

Subjects remain part of the academic-management system and may be attached to resources as optional metadata, but they no longer generate Vault folders.

Archive is a first-class top-level destination backed by Batch containers. A batch has its own independent category/year/semester/folder organization while reusing the canonical resource Storage object. `archive_resources` stores the Archive placement; it no longer acts as an independent copy of the resource.

Top-level resource categories reset nested navigation state when re-entered from the main Resources page.

## Vault navigation finalization — 2026-10-06

Normal category cards and Archive descendant cards use explicit, separate navigation modes. A selected archive batch keeps all downstream Archive navigation inside the historical snapshot renderer. Browse-by-Semester links go directly to Search with the selected semester ID, and Search applies that semester as a preserved filter.

## Archive rebuild & verification — 2026-10-06

The Archive is implemented as a shared snapshot-tree browser in both the student Vault and Management Center. `utils/archiveNavigation.js` resolves historical category/year/semester/Lab context from the snapshot tree first, then surviving source-folder metadata, then retained subject metadata when older snapshots are incomplete; it does not read academic fields that do not exist on `archive_resources`. Folder badges aggregate descendants; folder detail pages remain direct-resource-only. Archive batch loading now shows loading/error states instead of silently converting backend failures into an empty tree, and stored-file URLs are signed only when resources are opened. See `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md`.

## Database migrations

The repository currently contains migration files:

```text
003 → 032
```

The current repository migration sequence is represented by the SQL files in `database/migrations/`. Migration 026 is the forward migration for the folder-first Vault and batch-snapshot Archive. Migration 027 removes legacy Subject → resource-folder automation from older deployments. Migration 028 repairs incomplete Archive-folder context in legacy snapshots. Migration 029 adds a non-destructive source-folder/subject fallback repair for older snapshots whose archive rows still lack enough context. Migration 030 persists historical academic context for legacy archive rows. Migration 031 makes folders optional for active resources, makes Archive independent, reconciles legacy archive rows to canonical resources, and adds direct Archive upload/folder/archive/restore/delete behavior. Migration 032 repairs legacy Lab ID mappings, reasserts safe archive-folder subtree archiving, and publishes the versioned public homepage-count RPC.

Migration 026 uses the corrected PostgreSQL conflict targets and now guards its archive-state constraint against the duplicate-constraint replay error. Migration 027 removes legacy Subject → resource-folder automation from older deployments. Migration 028 repairs missing inherited Archive-folder context and is safe to re-run. Migration 029 repairs additional source-folder/subject fallback cases and is also safe to re-run. Migration 030 adds non-destructive historical context; Migration 031 is the main forward migration for optional folders and independent Archive semantics; Migration 032 is the repair/hardening follow-up and is required for the current release candidate. The repository cannot by itself establish which migrations are currently applied in a live Supabase project; verify the live migration state before running SQL.

These SQL files are ordered migrations. Future schema/Storage/RLS changes should use a new migration. Migration 026 has a narrow replay-safety correction that preserves its original schema definition because some deployment workflows replay the full directory.

See [`database/README.md`](database/README.md) for the schema, migration, RLS, and Storage details.

## Local development

Requirements:

- Node.js 18+
- Supabase configuration for live data

```bash
npm install
npm start
```

The static app is served on port `5500`.

Environment/config notes:

- `.env` is local and must not be committed.
- `npm run generate:env` creates the local Supabase configuration used by the application.
- `.env.example` documents the required variable shape.
- This QA/testing ZIP intentionally includes `.env` and `config/supabase.config.local.js` so the supplied Supabase project can be exercised immediately. Both files remain Git-ignored and are not part of the repository commit; do not force-add them when pushing this snapshot to a remote repository.
- This QA/testing ZIP also intentionally includes `.git/` with a local `main` snapshot commit so the project opens as a working Git repository after extraction. The embedded repository has no remote configured; add your own remote before pushing.

## Documentation

- [`README.md`](README.md) — current project overview and release status
- [`DEVELOPMENT_HISTORY.md`](DEVELOPMENT_HISTORY.md) — canonical chronological development record
- [`database/README.md`](database/README.md) — database, migrations, RLS, Storage, and deployment notes
- [`services/STORAGE_ARCHITECTURE.md`](services/STORAGE_ARCHITECTURE.md) — current academic-resource Storage design
- [`ChE-Vault-Final-Architecture-Recheck-2026-10-08.md`](ChE-Vault-Final-Architecture-Recheck-2026-10-08.md) — consolidated final architecture, UI polish, verification, and deployment report

## Release readiness

Before production deployment, complete the remaining application/hosting checks:

```text
[ ] Production environment variables configured in the hosting platform
[ ] Supabase migration state verified against the live project
[x] Storage buckets/policies verified in the live project
[x] Roles/RLS verified in the live project
[ ] Sign-in / sign-up / password reset browser smoke test
[ ] Resource upload/edit/move/archive/restore/delete browser test
[x] Folder create/rename/move/delete and nested-folder browser test (including Archive custom-folder rename/delete)
[ ] Lab fixed-section navigation and protection test
[ ] Full-semester and individual-resource archive/restore test
[ ] Student onboarding + Admin approval browser test
[ ] Teacher, Alumni, and Gallery management browser test
[ ] Settings and branding browser test
[ ] Members-only academic-resource test with anonymous, unclaimed, claimed, and admin accounts
[ ] Desktop/tablet/mobile regression test
[ ] Production deployment to the chosen hosting platform
```

## Project history

The canonical Git history in [`DEVELOPMENT_HISTORY.md`](DEVELOPMENT_HISTORY.md) records the repository through the current `main` history. Git itself remains authoritative for exact patches, commit ancestry, and file-level changes.

## Vault hub layout note

The Vault landing page retains the **Browse by Semester** academic dashboard above the category cards. It surfaces the four academic years with Odd/Even semester links and reuses the live academic structure for its labels. The folder-first category navigation remains below it.

## 2026-10-05 navigation and upload hardening

The final Resource Manager flow is:

```text
Category → Academic Year → Semester → Folder → Resources
```

It includes hierarchy-aware Previous Page navigation, Back to Resources, nested folders, fixed Lab sections, and an upload/edit dialog that remains open until the asynchronous Storage + database operation succeeds. Storage/database failures stay visible for retry.

The Management Center sidebar provides Home and Back to Vault utility controls. The temporary floating Home overlay is not part of the current application.

## 2026-10-06 — Vault navigation finalization

- Finalized Vault navigation mode separation: an `archiveBatchId` keeps all downstream Archive card navigation inside the historical Archive renderer.
- Restored the shared nested-folder count helper in the Vault.
- Browse by Semester now links directly to Search with the selected semester ID; Search preserves and applies that semester context.

## Latest Vault architecture — 2026-10-08

Migration 031 + Migration 032 complete the resource-location/archive refinement:

- Category → Academic Year → Semester → **optional** Folder → Resource.
- Resources can be stored directly in a semester without creating a custom folder.
- Lab Reports, Quiz Notes, and Lab & Quiz Questions remain fixed Lab sections, with user-created folders allowed beneath them at every semester level.
- Archive is independently organized by Batch → Category → Year → Semester → optional Archive Folder. Individual resource archive actions do not clone the active folder path.
- Resources have one canonical `resources` row/Storage object; `archive_resources` is the Archive placement. Deleting the canonical resource removes its Archive placement, eliminating stale/ghost archive entries.
- Admins can upload directly to an existing Archive batch, create independent Archive folders, archive complete active folders, delete Archive resources, and restore direct Archive uploads to a chosen active location.
- Archived resources are searchable from the main Vault Search page; Management Center Archive retains its administrative search.
- Homepage resource totals and semester totals come from a public aggregate RPC that counts all active canonical resources, including archived resources and folderless resources. The homepage no longer substitutes an RLS-limited `resources.length` value such as 22 when that RPC is unavailable.
- Archive detail pages show **Back to Resources | Back to Archive | Previous** in one aligned row. Back to Resources returns to the main Vault, Back to Archive returns to the *current* batch, and Previous is available from the Archive category level downward, climbing exactly one level at a time (folder → semester → year → Lab section → category → batch).
- Management Center Archive uses the standard routed Back to Resources link.
- The main Search toolbar is **Search + Category + Folder + Semester + Sort**. Folder choices are loaded from the selected category's real Vault folders; Subject is metadata/search text, not a navigation filter.
- Lab section counts include direct semester resources that have no custom `folder_id` but do have the fixed section's `lab_section_id`.
- Custom Archive folders can be renamed and deleted when empty; fixed Lab archive system sections cannot be renamed or deleted.
- Homepage **Students** and Management Center **Total Students** both come from one authoritative `getStudentCount()` — an exact `students.id` COUNT that includes students in inactive batches and is not derived from the embedded `batches!inner` student rows. If the count cannot be read the homepage shows “—” instead of 0.

Deployment: apply `database/migrations/031_resource_locations_independent_archive.sql` and then `database/migrations/032_archive_lab_mapping_repair.sql` to the live Supabase project if they are not already installed. Apply only unapplied migrations.

See `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md` for the full audit, defects found, fixes, tests, and deployment notes.

## Realtime-test fixes — 2026-10-08 (second pass)

- **Search no longer renders a blank screen.** Root cause: `getFilterState('search')` returns `null` for a fresh session, and `SearchPage` read `.search` off it after clearing `library-app` and before drawing anything — so every first visit threw and left an empty page. The saved-filter restore is now null-safe (`restoreSearchState()`), the page shell (header, hub navigation, “Loading search…” status) is attached before the first `await`, and everything that can fail (auth, the membership check, filter metadata, the resource fetch, or any `success: false` result for them) ends in a visible **Search could not be loaded.** state with a **Reload Search** button. A failed membership check is reported as an error — it never shows the “create a profile” gate to a real member — and one failed signed URL leaves that card without a link instead of failing the whole page.
- **Vault → Search button.** The Search hub button uses the router's client-side swap; it now always lands on the results or on the error state, never on a blank page or a reload loop.
- **Archive navigation.** Archive detail pages show **Back to Resources | Back to Archive | Previous**. Previous now also appears at the Archive category level and climbs exactly one level at a time up to the batch.
- **Archive → Lab reset.** Every Archive transition is built from `createArchiveBatchRootState()` / `createArchiveCategoryEntryState()` (`pages/vault/VaultPage.js`), which always start from the navigation defaults. `Archive → Batch → Lab → Lab Notes → Folder → Back to Archive → Lab` therefore lands on Lab Notes / Quiz Notes / Lab Reports with no inherited section, year, semester or folder.
- **Authoritative student count.** `getStudentCount()` (`services/students.service.js`, exported through the services barrel) is the single source for the homepage **Students** stat and the Management Center **Total Students** card. On failure the homepage shows “—” (never 0) and the Management Center falls back to the rows it already loaded.
- **Management Center Archive.** Removed the “Search archived resources without walking the batch hierarchy” line under *Archive Batches*. The Search Archive box and button are unchanged; the button now always ends in results, “no results” or a visible *Archive search failed.* message, and is disabled while a search is running.
- **Vault Archive.** Removed the “Browse historical resources by Batch.” line beside the *Archive* heading. The heading, the batch cards and the Back to Resources button are unchanged.

### Running the tests

`npm run test:all` runs five suites: `folder_counts`, `archive_navigation`, `vault_navigation`, `resource_archive_architecture` and `search_navigation`. The last three also execute the real pages through `scripts/test/support/appHarness.mjs`, a dependency-free fake DOM that copies the project into a temp directory and replaces only the Supabase/service edge (it never copies `.env` or `config/supabase.config.local.js`, so a test cannot reach a live project). Set `CHE_VAULT_ROOT=/path/to/another/checkout` to run the same tests against a different copy of the project — for example the pre-fix code, where they fail.

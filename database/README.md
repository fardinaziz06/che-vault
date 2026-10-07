# ChE Vault Database

This directory contains the ordered Supabase SQL migrations and the database/Storage documentation for ChE Vault.

### Folder count semantics

The database stores only the resource-to-folder relationship. Folder count badges are derived in the application: each folder total includes resources directly in the folder plus all descendant folders at any depth. This is a presentation/service rule and does not change the underlying `resources.folder_id` relationship. The regression implementation lives in `utils/folderCounts.js`.


## Current state

The repository migration history currently runs from **003 through 032**:

```text
003 → 004 → 005 → 006 → 007 → 008 → 009 → 010 → 011 → 012
    → 013 → 014 → 015 → 016 → 017 → 018 → 019 → 020 → 021
    → 022 → 023 → 024 → 025 → 026 → 027 → 028 → 029 → 030 → 031 → 032
```

Migration 024 adds the public Alumni Directory and its photo Storage bucket. It also re-asserts the intended public-read policies for the Students, Batches, and Teacher directories and their public profile-photo objects. Those re-asserted policies grant **SELECT/read only**; existing admin-only write policies remain unchanged.

The live database remains the authority. The repository contains Migrations 026 through 032 for the folder-first Vault and Archive release. The live database remains the deployment authority; do not infer live migration state from the repository alone. Migration 027 is the follow-up cleanup for older deployments that still contain legacy Subject → resource-folder automation. Migration 028 repairs legacy Archive snapshot context that may be incomplete after older archive backfills. Migration 029 fills additional source-folder/subject fallback cases, and Migration 030 persists the resolved historical year/semester/Lab context directly on `archive_resources` for stable navigation.

The migrations are maintained as ordered SQL files for manual Supabase SQL Editor execution. If the live database already contains these migrations, the files should not be blindly replayed; prefer applying only unapplied migrations. Migration 026 contains a narrow replay-safety guard for the archive-state constraint because some deployment workflows re-execute the full migration directory.

## Migration index

| File | Change |
|---|---|
| `003_academic_structure.sql` | Creates `academic_years`, `semesters`, and `subjects`; seeds Year 1–4 / eight semesters; establishes shared timestamp and Admin-access infrastructure. |
| `004_subjects_refinement.sql` | Adds decimal credits, `subject_code`, and `course_type` (`Theory` / `Sessional`) to subjects. |
| `005_resource_architecture.sql` | Creates fixed `categories` and `resources`; links resources to subjects/categories; adds archive fields, validation, indexes, view, and base RLS. |
| `006_storage_architecture.sql` | Creates the academic `resources` Storage bucket, upload/manage policies, and `is_super_admin()`. |
| `007_profiles_and_role_sync.sql` | Creates `profiles`; auto-creates profiles on signup; protects role changes; synchronizes `profiles.role` with Auth `app_metadata.role`; closes the original `is_admin()` dependency gap. |
| `008_config_consolidation.sql` | Renames `Lab` to `Lab Reports` and widens resource MIME support to the canonical file types. |
| `009_search_fts.sql` | Adds generated `resources.fts` data and a GIN index for full-text search. |
| `010_vault_stats_rpc.sql` | Adds the `get_vault_stats()` Postgres RPC used by Vault/admin statistics. |
| `011_storage_rls_repair.sql` | Repairs/recreates Storage RLS that could have failed because `is_admin()` was unavailable when the original policies were created. |
| `012_resources_rls_repair.sql` | Repairs/recreates resource/category write policies affected by the same historical dependency issue. |
| `013_batch_and_student_directory.sql` | Creates admission `batches`, official `students` records, constraints, indexes, RLS, and the optional claimed-profile relationship. |
| `014_student_profile_claiming.sql` | Adds `claimed_at` and the original direct self-claim RPC. This is historical and was later superseded by Admin-approved onboarding. |
| `015_department_gallery.sql` | Creates `gallery_memories`, `gallery_media`, and the public `gallery` Storage bucket with access policies. |
| `016_app_settings.sql` | Creates singleton `app_settings` and the public `branding` Storage bucket for persistent application identity/logo/banner. |
| `017_department_teachers.sql` | Creates the Department Teacher Directory database layer with minimal teacher metadata and Admin/Super Admin management. |
| `018_student_and_teacher_photo_uploads.sql` | Adds Storage-backed student/teacher photo paths, dedicated buckets/policies, and the student self-service avatar RPC. |
| `019_academic_resources_members_only.sql` | Makes academic resource rows and objects member-only: claimed students and Admin/Super Admin; makes the `resources` bucket private. |
| `020_student_profile_claim_requests.sql` | Replaces direct self-claim with Admin/Super Admin review of pending claim requests for existing student rows. |
| `021_student_profile_requests.sql` | Evolves onboarding into student-submitted profile requests. Approval creates an official row or links an existing batch+roll match, then claims the account. Final hardening prevents overwriting existing official records and derives email from the authenticated user. |
| `022_folder_nav_external_url_hod.sql` | Adds optional external URLs to resources (including URL-only resources), adds the `Suggested Videos` category, and expands the allowed teacher title list to include Head of Department. |
| `023_student_request_nickname_bio.sql` | Adds optional nickname and bio to student-submitted profile requests and approval flow, exposing submitted/display values to the Admin review view. Existing official student rows remain protected from applicant overwrite. Migration 023 is part of the live synchronized schema. |
| `024_alumni_directory.sql` | Creates the standalone public Alumni Directory, Admin/Super Admin Alumni Manager data layer, `alumni-photos` Storage bucket, Alumni RLS/grants, public-read photo access, admin-only writes, inactive-record handling, and explicit public-read reassertion for Students/Batches/Teachers and their directory photos. |
| `025_resource_file_size_storage_authority.sql` | Removes the historical 25 MB `resources.file_size` ceiling and leaves the maximum academic resource object size to Supabase Storage global/bucket configuration while retaining the positive-size check. |
| `026_vault_folder_archive_architecture.sql` | Converts Vault navigation to Category → Academic Year → Semester → Folder → Resource; makes Subject optional metadata; adds `resource_folders`, fixed Lab system sections, folder-aware resource location validation, batch snapshot archive tables/RPCs, archive restore, legacy archive import, folder-driven context/stat views, and matching RLS. Existing Storage objects are not copied or reorganized. |
| `027_remove_legacy_subject_folder_automation.sql` | Removes unmanaged legacy Subject → `resource_folders` triggers from older deployments; preserves existing folder rows and the normal Subjects `updated_at` trigger. |
| `028_repair_archive_snapshot_context.sql` | Repairs missing inherited category/year/semester context in historical `archive_folders` rows and backfills missing `archive_resources.category_id`; safe to re-run and non-destructive. |
| `029_repair_archive_navigation_sources.sql` | Repairs remaining historical Archive rows from surviving source-folder ancestry or an unambiguous subject → semester → academic-year relationship; safe to re-run and non-destructive. |
| `030_archive_resource_historical_context.sql` | Persists historical year/semester/Lab context on legacy archive resource rows and updates future archive creation to capture that context. |
| `031_resource_locations_independent_archive.sql` | Makes active folders optional, adds explicit resource year/semester/Lab context, reconciles legacy Archive rows to canonical resources, makes Archive folders independent, adds direct Archive upload/folder/folder-archive/delete/restore support, and publishes the archive-inclusive homepage count implementation. |
| `032_archive_lab_mapping_repair.sql` | Replay-safe hardening for the independent Archive model: repairs Lab archive/live section ID separation, rebuilds restore and whole-folder archive RPCs, validates Archive folder ancestry, and exposes the versioned `get_public_resource_counts_v2()` RPC used by the homepage. |

> **Migration 026 execution note:** The final migration uses explicit `WHERE` conflict predicates for the partial unique indexes and `NULL::uuid` where an archive-folder seed query needs an explicit UUID type. The repository copy also guards the `resources_archive_state_check` addition with a `pg_constraint` lookup so an already-present constraint does not block a replay of this specific statement. This does not change the intended constraint definition.
>
> **Migration 027 execution note:** Apply `027_remove_legacy_subject_folder_automation.sql` once to a database that needs legacy Subject → `resource_folders` trigger cleanup. The migration preserves existing folder rows and the standard `trg_subjects_updated_at` trigger. An optional audit query at the bottom verifies that no such legacy trigger remains. If your tooling replays the full migration directory, Migration 026 now guards the previously failing duplicate-constraint statement, but production deployments should still prefer unapplied-only execution.

## Core schema

### Academic structure

```text
academic_years
└── semesters
    └── subjects
        └── resources
```

Every subject belongs to one semester; every semester belongs to one academic year. A resource carries explicit academic year/semester context; folder_id is optional and subject remains optional metadata. Lab resources may also carry an explicit Lab section.

### Resource and Vault model

The academic structure remains:

```text
academic_years
└── semesters
    └── subjects
```

But Vault navigation is now folder-first:

```text
category
└── academic year
    └── semester
        └── resource_folders
            └── resources
```

`resources` keeps the existing file metadata plus:

```text
category_id
folder_id        -- real Vault location
subject_id       -- optional metadata only
storage_path
file_name
file_type
file_size
is_archive
archive_year     -- legacy compatibility only; new batches use snapshots
is_active
external_url
...
```

`subject_id` is nullable and uses `ON DELETE SET NULL`. Deleting a subject therefore cannot delete a resource.

### Active categories

Exactly eight database-backed categories are active:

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

Archive is the ninth top-level Vault card, but it is synthetic UI data backed by archive batch tables rather than a `categories` row. The active category-card UI uses the shared `CATEGORY_DISPLAY_META` model, including the dedicated orange accent token for Assignment & Others.

### Lab system hierarchy

`Lab` contains three fixed system sections:

```text
Lab Reports
Quiz Notes
Lab & Quiz Questions
```

These sections are protected system folders and cannot be renamed, moved, or deleted through normal admin writes. Each section continues into Year → Semester → Folder → Resource.

### Folder table

`resource_folders` stores the application-level organization:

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

Nested folders are supported. The initial navigation UI emphasizes the normal custom-folder level directly below a semester, while the database already supports safe descendant moves and cycle prevention.

### Archive snapshot tables

```text
archive_batches
├── archive_folders
└── archive_resources
```

A batch is a historical snapshot container such as `Batch 25`. Archiving records the folder/resource organization at that time while reusing the original `storage_path`; files are not physically copied into a second Storage hierarchy.

Archive supports both individual-resource snapshots and full-semester snapshots. Restore can rebuild missing active folder hierarchy from the archived snapshot before reactivating the resource.

### Archive navigation context — 2026-10-06

`archive_resources` intentionally uses `archive_folder_id` as the historical location key. Academic year and semester are resolved from `archive_folders` and their ancestor chain, then from surviving source-folder metadata, then from retained subject metadata only when older snapshot context is incomplete. Do not add or depend on `resource.semester_id` for Archive navigation. Migrations 028–029 repair legacy snapshots without deleting historical resources or Storage objects.

### Student Directory

```text
batches
└── students
```

A student belongs to one batch. `claimed_profile_id` links an official student record to an authenticated profile when the identity has been approved/claimed.

Students are publicly viewable in the directory; write operations remain Admin/Super Admin controlled.

### Gallery

```text
gallery_memories
└── gallery_media
```

The model intentionally remains lightweight: memories contain media items that can be uploaded images/videos or external links.

### Teacher Directory

Teacher records intentionally use a small data model:

```text
name
email
title
photo_path / photo_url as applicable to the current implementation
```

The public directory is served through `/teachers`; management is under `/admin/teachers`.

### Alumni Directory

```text
alumni
```

Alumni are deliberately stored separately from current students. There is **no Alumni role**, no account-claim flow, and no link to `batches`; an Alumni row is a public directory entry managed by Admin/Super Admin.

Core fields:

```text
full_name
graduation_year
current_position
organization
specialization
location
higher_studies
profile_url
bio
photo_path
is_active
created_at
updated_at
```

`graduation_year` represents the alumnus' batch/graduation year. Optional text fields are stored as `NULL` when unknown rather than empty strings. `profile_url` is restricted to `http://` or `https://` values by a database constraint.

Active alumni are public. Inactive alumni remain visible to Admin/Super Admin for management but are hidden from public readers by RLS.

### Settings

`app_settings` is a singleton row (`id = 1`) containing:

```text
app_name
department_name
institution_name
logo_path
banner_path
```

## Authentication and roles

The trusted role is:

```text
auth.users.raw_app_meta_data ->> 'role'
```

Valid values:

```text
student
admin
super_admin
```

`public.profiles.role` is the synchronized/queryable copy.

Helpers:

```text
is_admin()
is_super_admin()
is_claimed_student()
```

Role hierarchy:

```text
Student     level 0
Admin       level 1
Super Admin level 2
```

## Final student onboarding architecture

Migrations 014, 020, and 021 represent three real stages of the feature.

### 014 — direct self-claim

A signed-in user could directly claim an unclaimed official row.

### 020 — Admin-approved claim request

Direct claiming was replaced with a pending request reviewed by Admin/Super Admin.

### 021 — current profile-submission model

The request now contains the student's submitted profile information:

```text
AUTH USER
   ↓
PROFILE REQUEST
   ↓
PENDING
   ↓
ADMIN REVIEW
   ├── REJECTED → remains unclaimed
   └── APPROVED
          ↓
   existing batch+roll → link official row
          OR
   no match → create official row
          ↓
        CLAIMED
```

Final hardening rules:

- An existing official student record is not overwritten by applicant-submitted fields.
- Submitted values reach the official table only when approval creates a new official row.
- Applicant email is derived from the authenticated user.
- Approval/claim writes occur through guarded database functions.
- Student-submitted data is evidence for onboarding, not an unrestricted directory edit path.

## Row Level Security summary

| Area | Read | Write |
|---|---|---|
| Academic years / semesters / subjects | Public | Admin / Super Admin |
| Categories | Public | No normal write policy |
| Resources | Claimed student + Admin / Super Admin | Admin / Super Admin |
| Vault folders | Claimed student + Admin / Super Admin | Admin / Super Admin; fixed Lab system folders are trigger-protected |
| Archive batches / folders / resources | Claimed student + Admin / Super Admin | Admin / Super Admin |
| Students | Public directory read | Admin / Super Admin; onboarding through guarded RPCs |
| Gallery | Public | Admin / Super Admin |
| Teachers | Public | Admin / Super Admin |
| Alumni | Public for active records; Admin / Super Admin also see inactive records | Admin / Super Admin |
| App settings | Public | Admin / Super Admin |

Public directory read does **not** imply public modification. Guests can browse Students, Teachers, and active Alumni, while directory writes remain protected.

## Storage buckets

| Bucket | Purpose | Current access |
|---|---|---|
| `resources` | Academic files | Private; claimed students + Admin/Super Admin read; Admin/Super Admin manage |
| `gallery` | Gallery media | Public read; Admin/Super Admin manage |
| `branding` | Site logo/banner | Public read; Admin/Super Admin manage |
| `student-avatars` | Student photos | Public read; owner/admin management according to existing student-photo policies |
| `teacher-photos` | Teacher photos | Public read; Admin/Super Admin manage |
| `alumni-photos` | Alumni profile photos | Public read; Admin/Super Admin manage |

Table RLS and Storage object RLS are separate and both must remain aligned.

## Resource access model

The final rule for academic resources is:

```text
Anonymous                          → no access
Signed in, no claimed student     → no access
Signed in, claimed student        → read access
Admin                              → read + management
Super Admin                        → read + management
```

Migration 019 changed both the `resources` row policy and the Storage bucket/object access. Making only the application UI private would not have been sufficient because direct Supabase access could bypass the UI.

## Directory visibility model

The public people-directory policy is intentionally different from academic resources:

```text
Students   → public read
Teachers   → public read
Alumni     → public read when active

Anonymous  → may browse public directory information
Users      → may browse public directory information
Admins     → may browse + manage directory records
```

The public-read reassertion in migration 024 is **SELECT-only**. It does not replace the existing Admin/Super Admin write controls for Students, Batches, or Teachers.

## Repair migrations

`011` and `012` are intentionally preserved as repair migrations.

Earlier policies called `is_admin()` during `CREATE POLICY`. Because that function was originally missing when some earlier migrations could run, tables/buckets could exist while dependent policies did not. The repair migrations reassert those functions/policies idempotently.

Do not remove these historical migrations simply because the final state is now correct.

## Current migration policy

For future work:

1. Treat `003`–`027` as ordered historical migrations; do not casually edit applied migrations. Migration 026 contains one documented replay-safety amendment that preserves its original schema definition because a deployment workflow may re-execute the full directory.
2. Add a new migration for a future schema/Storage/RLS change.
3. Update this README with the new migration.
4. Update `DEVELOPMENT_HISTORY.md` with the corresponding application/feature wave.
5. Do not use the README as proof that a migration has been applied to a live project; verify the actual Supabase database when needed.

## Verification checklist

The following live database/Storage/RLS objects are considered verified in the current Supabase project:

```text
[x] academic_years
[x] semesters
[x] subjects
[x] categories
[x] resources
[x] resource_folders
[x] archive_batches
[x] archive_folders
[x] archive_resources
[x] profiles
[x] batches
[x] students
[x] gallery_memories
[x] gallery_media
[x] app_settings
[x] department_teachers
[x] alumni

[x] resources bucket
[x] gallery bucket
[x] branding bucket
[x] student-avatars bucket
[x] teacher-photos bucket
[x] alumni-photos bucket

[x] is_admin()
[x] is_super_admin()
[x] is_claimed_student()
[x] get_vault_stats()
[x] get_public_resource_counts()
[x] snapshot_resource_folder()
[x] archive_resource_to_batch()
[x] archive_semester_to_batch()
[x] restore_resource_from_archive()
[x] signup/profile trigger
[x] role protection + synchronization
[x] timestamp triggers
[x] table RLS
[x] Storage RLS
[x] onboarding/approval RPCs
[x] Alumni public-read / admin-write RLS
[x] Alumni photo Storage policies
```

The exact SQL definition of each object remains authoritative in `database/migrations/`.

## Semester naming in the application

The four-year/eight-semester model remains unchanged. Global semester numbers 1–8 map to Year 1 Odd, Year 1 Even, Year 2 Odd, Year 2 Even, Year 3 Odd, Year 3 Even, Year 4 Odd, and Year 4 Even. These are display labels in the application, not database migrations or changes to IDs, `semester_number`, `semester_type`, foreign keys, or resource assignments. The Vault groups semesters under each academic year and uses compact Odd/Even labels within each year; homepage and resource/category contexts use the full year+type label.

## Migration 026–030 deployment status — 2026-10-06

The repository contains the corrected Migration 026 folder-first architecture, Migration 027 legacy Subject → resource-folder cleanup, Migration 028 Archive snapshot-context repair, Migration 029 source-folder/subject fallback repair, and Migration 030 historical resource-context persistence. This documentation does not establish the current live Supabase migration state.

For a database already at Migration 027, apply Migration 028 once, then Migration 029 and Migration 030, to repair and persist incomplete Archive snapshot context. Migration 029 covers surviving source-folder and unambiguous subject-context fallbacks. Apply Migration 027 first when the legacy Subject → resource-folder automation may exist. If the deployment workflow replays the full migration directory, the specific `resources_archive_state_check` duplicate-constraint failure is guarded in Migration 026. Production deployments should still prefer applying only unapplied migrations.

## Live database verification status

The live project must be checked directly before marking the release synchronized. In particular, verify the installed migrations, run the Migration 027 Subject → folder trigger-audit query when that legacy behavior has ever been observed, and review Migration 028–029 results for archive folders with missing historical context.

### Batch 24 Archive context audit
### Batch 24 post-repair verification

After applying Migration 030, this compact check should show the two Provided Copies snapshots with non-null historical year/semester context. `source_year_id` / `source_semester_id` can remain null when the snapshot is already self-contained; the important columns for future navigation are `archive_year_id` and `archive_semester_id`.

```sql
SELECT
  ar.title,
  ar.academic_year_id AS archive_year_id,
  ar.semester_id AS archive_semester_id,
  ar.lab_section_id,
  af.name AS archive_folder,
  af.academic_year_id AS folder_year_id,
  af.semester_id AS folder_semester_id
FROM public.archive_resources ar
JOIN public.archive_batches ab ON ab.id = ar.archive_batch_id
JOIN public.archive_folders af ON af.id = ar.archive_folder_id
WHERE ab.batch_number = 24
  AND ar.category_id = (
    SELECT id FROM public.categories WHERE slug = 'provided_copies' LIMIT 1
  )
ORDER BY ar.title;
```

If either `archive_year_id` or `archive_semester_id` remains null after 030, inspect the earlier context-audit query above. That means the historical database did not retain enough information to identify the original academic location automatically and should be reviewed before deleting or moving any archive rows.


For the reported `Provided Copies → 2` case, this query shows the archived resource, its snapshot folder, the surviving source-folder context (when available), and the retained subject/semester fallback path without modifying data:

```sql
WITH batch AS (
  SELECT id
  FROM public.archive_batches
  WHERE batch_number = 24
  LIMIT 1
)
SELECT
  ar.id AS archive_resource_id,
  ar.title,
  af.name AS archive_folder_name,
  af.parent_archive_folder_id,
  af.category_id AS archive_category_id,
  af.academic_year_id AS archive_year_id,
  af.semester_id AS archive_semester_id,
  af.source_folder_id,
  sf.category_id AS source_category_id,
  sf.academic_year_id AS source_year_id,
  sf.semester_id AS source_semester_id,
  ar.subject_id,
  s.semester_id AS subject_semester_id,
  sem.academic_year_id AS subject_year_id
FROM public.archive_resources ar
JOIN batch b ON b.id = ar.archive_batch_id
JOIN public.archive_folders af ON af.id = ar.archive_folder_id
LEFT JOIN public.resource_folders sf ON sf.id = af.source_folder_id
LEFT JOIN public.subjects s ON s.id = ar.subject_id
LEFT JOIN public.semesters sem ON sem.id = s.semester_id
WHERE ar.category_id = (
  SELECT id FROM public.categories WHERE slug = 'provided_copies' LIMIT 1
)
ORDER BY ar.title;
```

For a healthy Batch 24 snapshot, the two rows should have either populated archive-folder year/semester fields or a clearly populated source/subject fallback path. A second useful check is:

```sql
SELECT
  af.id, af.name, af.parent_archive_folder_id,
  af.category_id, af.academic_year_id, af.semester_id,
  af.source_folder_id
FROM public.archive_folders af
JOIN public.archive_batches ab ON ab.id = af.archive_batch_id
WHERE ab.batch_number = 24
ORDER BY af.name;
```

Run Migrations 028, 029, and 030 against a database that may contain incomplete historical context. All three are idempotent/non-destructive. Migration 030 also updates `archive_resource_to_batch` so future snapshots persist academic context directly on the archived resource row.


## Migration 031/032 deployment notes — 2026-10-08

For a database that has not yet adopted the optional-folder/independent-Archive model, apply these in order:

```text
031_resource_locations_independent_archive.sql
                ↓
032_archive_lab_mapping_repair.sql
```

Migration 031 performs a one-time reconciliation of legacy `archive_resources` rows that do not have a canonical source resource. It creates the canonical archived resource without copying the Storage object, then tightens `archive_resources.source_resource_id` to `ON DELETE CASCADE`. It also normalizes legacy Lab archive context before that canonical resource is inserted.

Migration 032 is safe to use as the repair/hardening step when an earlier 031 revision was already applied. It reasserts that `archive_resources.lab_section_id` points to `archive_folders` while `restore_lab_section_id` points to live `resource_folders`, rebuilds the archive-folder subtree RPC, and publishes `get_public_resource_counts_v2()`.

Do not infer the live migration state from the repository. In Supabase SQL Editor, check the existing schema/functions first and apply only the migration(s) that are missing. Afterward, run the verification queries in `ChE-Vault-Final-Architecture-Recheck-2026-10-08.md`.

### 2026-10-08 UI/data correction contract

No new migration is required for this correction pass. The existing `archive_folders` admin RLS policy already allows the rename/delete operations used by the Management Center. Application code rejects system Lab archive folders and requires custom archive folders to be empty before deletion.

The shared folder-count logic also treats a folderless resource with a valid Lab `lab_section_id` as belonging to that fixed system section, so direct semester uploads are counted correctly without inventing a custom folder relationship.

### Public homepage count contract

`get_public_resource_counts_v2()` is aggregate-only and intentionally callable by `anon` and `authenticated` users. Its `total_resources` value is `count(*)` over active canonical `resources`, so archived resources are included. Semester counts use `resources.semester_id` directly, so folderless resources are included. The homepage calls this versioned RPC and no longer falls back to an RLS-limited `resources.length` value.

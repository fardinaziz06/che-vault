# database/migrations

SQL migration files for ChE Vault, in execution order.

## How to apply

1. Open your Supabase project dashboard.
2. Navigate to **SQL Editor → New Query**.
3. Paste the contents of the migration file and run it.

> Run migrations **in order**. Each file is idempotent (`IF NOT EXISTS`,
> `ON CONFLICT DO NOTHING`) so re-running a file is safe.

---

## Migration index

| File | Description |
|------|-------------|
| `003_academic_structure.sql` | Introduces `academic_years`, `semesters` (new schema), and `subjects` tables. Seeds the four RUET ChE academic years and eight semesters. Subjects are left empty for Vault Console management. |
| `004_subjects_refinement.sql` | Refines the `subjects` table: changes `credits` to `NUMERIC(3,1)` for decimal support; adds optional `subject_code` TEXT column; creates `subject_course_type` ENUM and adds `course_type` column defaulting to `'Theory'`. |
| `005_resource_architecture.sql` | Resource Database Architecture. Creates `categories` (fixed, pre-seeded with the 6 system categories — no add/remove capability) and `resources` (the academic files). Every resource belongs to exactly one category and one subject by FK; semester and academic year are transitively guaranteed via the existing `subjects → semesters → academic_years` chain. Archive is a flag (`is_archive` / `archive_year`), not a category. Adds FKs, CHECK constraints, indexes, RLS, and an `updated_at` trigger. Also adds an optional read-only `resources_with_context` view. No UI or upload logic included. |
| `006_storage_architecture.sql` | Storage Architecture for Academic Resources (Milestone 3.4B). Creates/configures the `resources` Supabase **Storage bucket** (the file store the `resources` table's `storage_path` column points into) and adds the `is_super_admin()` helper. Defines Row Level Security on `storage.objects`: public read, Admin upload/replace/delete scoped to the `resources` bucket, Super Admin full access to every bucket. No table schema changes — DML/policy-only. See `services/STORAGE_ARCHITECTURE.md` for the companion JS Storage Service. |
| `007_profiles_and_role_sync.sql` | User Profiles & Role Synchronization (Milestone 3.2 — Supabase Auth Integration). Creates the `profiles` table (display name, role, avatar), the `handle_new_user()` trigger that auto-provisions a profile row on every signup, `protect_profile_role()` (blocks a non-admin from changing their own role), and `sync_role_to_app_metadata()` (mirrors an admin's role change into the JWT). Also **materializes `is_admin()` for real** in `003_academic_structure.sql` — see the note under Milestone 3.3 below — and backports `006`'s `DROP POLICY IF EXISTS` idempotency pattern onto `003`'s policies. |
| `008_config_consolidation.sql` | Resource-Type & Category Config Consolidation (Milestone 3.3.1). Renames the `categories` row `'Lab'` → `'Lab Reports'` (slug `lab` unchanged) so the database's own display name matches what every UI layer already called it. Widens `storage.buckets('resources').allowed_mime_types` from 7 to 11 MIME types (adds doc/ppt/xls/xlsx) to match the `resources.file_type` CHECK constraint's existing 11-extension allow-list. |
| `009_search_fts.sql` | Full-Text Search Preparation (Milestone 3.3.7). Adds `resources.fts`, a generated, weighted `tsvector` column (title > description > file_name) plus a GIN index — the column `search.service.js` was written to query but that was never shipped. See that file's header for why subject/category name matching is handled in `search.service.js` itself rather than folded into this generated column. |
| `010_vault_stats_rpc.sql` | Vault Stats RPC (Milestone 3.3.8). Ships `get_vault_stats()` — the Postgres function `stats.service.js#getVaultStats()` already calls via RPC, previously undefined. Returns `total_resources` / `subjects` / `semesters` / `users` / `archives` counts plus a `by_category` breakdown, as one aggregate JSON object. `SECURITY DEFINER` (see the migration's own header for why) with an internal `is_admin()` guard. |
| `011_storage_rls_repair.sql` | Storage RLS Repair (Milestone 3.3.9). `006`'s 5 `storage.objects` policies all call `is_admin()` in their `USING`/`WITH CHECK` clauses, and Postgres resolves that at `CREATE POLICY` time — so if `006` ever ran before `is_admin()` was materialized for real (see `007`'s entry above), every one of those `CREATE POLICY` statements failed at creation, leaving zero storage policies live despite the bucket itself existing (`008`'s independent bucket upsert). Re-creates `is_admin()`, `is_super_admin()`, the bucket config (using `008`'s widened 11-MIME-type list, not `006`'s original 7), and all 5 policies — idempotent, safe to run regardless of what partially applied before. |
| `012_resources_rls_repair.sql` | Resources RLS Repair (Release Candidate debugging pass). The same class of bug `011` fixed for `storage.objects` also hit `005`'s own `resources_insert_admin` / `resources_update_admin` / `resources_delete_admin` — all three call `is_admin()` at `CREATE POLICY` time, so if `005` ever ran before `is_admin()` existed, those 3 policies failed to create while `CREATE TABLE resources`/`categories`, the seed data, and both `_select_public` policies (none of which reference `is_admin()`) succeeded regardless. `011` was scoped to storage only and never re-asserted these, so the gap survived that repair pass — reproduced locally by replaying this project's migration history against a stand-in Postgres schema (see this file's own header for the full trace). Re-creates `is_admin()` and all 4 `resources`/`categories` policies — idempotent, safe to run regardless of what partially applied before. |

---

## Schema overview (Milestone 3.3)

```
academic_years
  id            UUID  PK
  year_number   SMALLINT  UNIQUE  (1–4)
  label         TEXT              e.g. "Year 1"
  description   TEXT
  is_active     BOOLEAN
  display_order SMALLINT
  created_at    TIMESTAMPTZ
  updated_at    TIMESTAMPTZ

  └── semesters  (FK: academic_year_id → academic_years.id  CASCADE)
        id              UUID  PK
        academic_year_id UUID  FK
        semester_type   TEXT  CHECK ('odd' | 'even')
        label           TEXT              e.g. "1st Semester"
        semester_number SMALLINT          global 1–8
        total_credits   SMALLINT          cached aggregate
        description     TEXT
        is_active       BOOLEAN
        display_order   SMALLINT
        created_at      TIMESTAMPTZ
        updated_at      TIMESTAMPTZ

        └── subjects  (FK: semester_id → semesters.id  CASCADE)
              id            UUID  PK
              semester_id   UUID  FK
              name          TEXT                       e.g. "Fluid Mechanics"
              code          TEXT  nullable              legacy code field
              subject_code  TEXT  nullable              e.g. "CHE 2101" (preferred)
              credits       NUMERIC(3,1)  CHECK > 0    e.g. 1.5, 2.0, 3.0, 4.5
              course_type   subject_course_type ENUM   'Theory' | 'Sessional' DEFAULT 'Theory'
              description   TEXT  nullable
              display_order SMALLINT                   drag-and-drop sort key
              is_active     BOOLEAN                    soft-delete
              created_at    TIMESTAMPTZ
              updated_at    TIMESTAMPTZ
```

## Row Level Security

All three tables follow the same policy pattern:

| Operation | Allowed for |
|-----------|-------------|
| SELECT    | Everyone (anon) |
| INSERT    | Admin / Super Admin |
| UPDATE    | Admin / Super Admin |
| DELETE    | Admin / Super Admin |

The `is_admin()` helper function is used by every RLS policy in this
project, including `005`, `006`, and `007`'s:

```sql
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin')
$$;
```

> **Fixed in Milestone 3.2:** this function was previously documented
> here as "make sure it exists" — i.e. only ever written as a *comment*
> in `003_academic_structure.sql`, never as an executed statement. A
> fresh project applying `003` from an empty database had no file that
> actually created it. `007_profiles_and_role_sync.sql` added three
> more dependents (two RLS policies + one trigger) and made that gap
> worth closing at the source, so `003_academic_structure.sql` now
> contains a real, executed `CREATE OR REPLACE FUNCTION is_admin()` —
> the snippet above is no longer just documentation. `003`'s
> `CREATE POLICY` statements were also missing the `DROP POLICY IF
> EXISTS` guards `006` already used, so re-running `003` (which this
> file has always claimed is safe) actually errored on a second run;
> that's fixed too. Both fixes were found by actually applying every
> migration to a real local Postgres while verifying `007` — see
> `scripts/test/`.

---

## Schema overview (Milestone 3.4A) — Resource Database Architecture

```
categories                              (fixed, pre-seeded — see Section 6 of 005)
  id              UUID  PK
  name            TEXT  UNIQUE   e.g. "Class Notes"
  slug            TEXT  UNIQUE   e.g. "class_notes" (stable code key)
  description     TEXT
  display_order   SMALLINT       fixed 1-6
  created_at      TIMESTAMPTZ
  updated_at      TIMESTAMPTZ

resources
  id              UUID  PK
  title           TEXT
  description     TEXT           nullable
  file_name       TEXT
  file_type       TEXT           CHECK against a fixed extension allow-list
  file_size       BIGINT         bytes; CHECK 0 < size ≤ 25MB
  storage_path    TEXT  UNIQUE   path inside the Supabase "resources" bucket
  category_id     UUID  FK → categories(id)  ON DELETE RESTRICT
  subject_id      UUID  FK → subjects(id)    ON DELETE CASCADE
  uploaded_by     UUID  FK → auth.users(id)  ON DELETE SET NULL, nullable
  upload_date     TIMESTAMPTZ
  updated_at      TIMESTAMPTZ
  is_archive      BOOLEAN
  archive_year    SMALLINT       nullable; required together with is_archive
  is_active       BOOLEAN
```

**The four "belongs to exactly one" rules:**

| Rule | How it's enforced |
|---|---|
| One Category | `resources.category_id` — `NOT NULL` FK |
| One Subject | `resources.subject_id` — `NOT NULL` FK |
| One Semester | Transitive: every subject has exactly one `semester_id` (`NOT NULL` FK from migration 003) |
| One Academic Year | Transitive: every semester has exactly one `academic_year_id` (`NOT NULL` FK from migration 003) |

No `semester_id` / `academic_year_id` columns were added directly to `resources` — they would duplicate information already guaranteed by the `subjects → semesters → academic_years` chain and could drift out of sync. The optional `resources_with_context` view (Section 7 of `005_resource_architecture.sql`) exposes all four levels pre-joined for read-only convenience.

**Categories are fixed.** The six rows (Books, Class Notes, Lab Reports, CT Questions, Semester Questions, Provided Copies — `Lab` renamed to `Lab Reports` in `008_config_consolidation.sql`, Milestone 3.3) are seeded once by the migration. There is no INSERT/UPDATE/DELETE RLS policy on `categories` at all, so the table cannot be modified through the anon/authenticated API regardless of role — this is the database-level guarantee that no add/remove functionality exists for categories.

**Archive is not a category.** It's represented on the resource itself: `is_archive BOOLEAN` + `archive_year SMALLINT`, with a CHECK constraint requiring both or neither to be set.

### Row Level Security (Milestone 3.4A)

| Table | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| `categories` | Everyone (anon) | **None — no policy exists for any role.** |
| `resources` | Everyone (anon) | Admin / Super Admin (`is_admin()`) |

### Follow-up from Milestone 3.4A — resolved in Milestone 3.3

`resource.service.js`, `search.service.js`, and `stats.service.js` were written before the `subjects`-based academic hierarchy existed and referenced a legacy `course_id` / `file_path` / `file_url` shape ever since — they were intentionally left unmodified through 3.4A/3.4B/3.2 (DB-architecture-only scope in each of those). **Milestone 3.3 is that future milestone:** all three services have been rebuilt against `subject_id`, `category_id`, `storage_path`, `is_active`, and `is_archive` — see `services/resource.service.js`, `services/search.service.js`, and `services/stats.service.js` (the last backed by `010_vault_stats_rpc.sql`, above).

---

## Storage Architecture (Milestone 3.4B)

`006_storage_architecture.sql` is the Storage counterpart to `005_resource_architecture.sql`'s database tables — it provisions the **Supabase Storage bucket** that `resources.storage_path` points into, plus the access-control rules for the bytes themselves (separate from the `resources` *row's* RLS, which 005 already covers).

### What it creates

| Object | Type | Purpose |
|---|---|---|
| `storage.buckets` row `id = 'resources'` | Storage bucket | Holds every academic resource file. Public read, 25 MB size limit, MIME allow-list as a second line of defense behind the app-level extension allow-list. |
| `is_super_admin()` | SQL function | `TRUE` only for the exact `super_admin` role. Reuses the existing `is_admin()` pattern from `003_academic_structure.sql` (not redefined — only referenced). |
| 5 policies on `storage.objects` | RLS policies | See matrix below. |

### Folder structure inside the bucket

```
<academic-year-slug>/<semester-slug>/<subject-slug>/<current|archive>/<unique-file-name>

e.g.
year-2/semester-3-odd/fluid-mechanics-3f9a2b1c/current/lecture-1-intro-to-fluids_c0e0408b25.pdf
```

Every resource's `storage_path` (the column from migration 005) is one full path in this scheme. The path is built once at upload time by `services/core/storagePaths.js` and then stored verbatim — see `services/STORAGE_ARCHITECTURE.md` for the full design write-up, including why each segment is shaped the way it is.

### Row Level Security (Milestone 3.4B) — `storage.objects`

| Role | SELECT (read) | INSERT (upload) | UPDATE (replace) | DELETE |
|---|---|---|---|---|
| Anyone / Student | ✅ public | ❌ | ❌ | ❌ |
| Admin | ✅ public | ✅ `resources` bucket only | ✅ `resources` bucket only | ✅ `resources` bucket only |
| Super Admin | ✅ everywhere | ✅ everywhere | ✅ everywhere | ✅ everywhere |

Public SELECT mirrors the existing `resources_select_public` policy on the `resources` *table* from migration 005 — a resource's file is exactly as open as its metadata already is. A commented-out private-bucket variant (signed URLs only) is included at the bottom of `006_storage_architecture.sql` for projects that later need to gate file bytes behind authentication; `storage.service.js#getSignedUrl` already supports it with zero JS changes.

### Keeping storage in sync with the `resources` table

`services/storage.service.js#syncResourceRecord()` performs a narrow, whitelisted `UPDATE` against only the storage-tracking columns of `resources` (`storage_path`, `file_name`, `file_type`, `file_size`, `is_archive`, `archive_year`) after a successful upload / replace / archive / restore. It never touches `title`, `description`, `category_id`, `subject_id`, or `uploaded_by`, and never alters the table's structure — it relies entirely on the admin-write RLS policy `resources_update_admin` already defined in migration 005. `resource.service.js` itself remains unmodified, consistent with the "Known follow-up" note above.

---

## Profiles & Role Synchronization (Milestone 3.2)

`007_profiles_and_role_sync.sql` is the database half of the Supabase Auth Integration milestone — the JS half is `services/auth.service.js` (`signUp`, `signIn`, `resendConfirmationEmail`, …) and the four pages under `pages/auth/`. It formalizes the `profiles` table `services/user.service.js` was already written against, and answers the question that file's header comment left open: how `profiles.role` and the JWT's `app_metadata.role` stay in sync.

### Schema

```
profiles                                (1:1 with auth.users)
  id            UUID  PK  FK → auth.users(id)  ON DELETE CASCADE
  display_name  TEXT      nullable; seeded from signup's raw_user_meta_data.full_name
  role          TEXT      CHECK ('student' | 'admin' | 'super_admin')  DEFAULT 'student'
  avatar_url    TEXT      nullable
  created_at    TIMESTAMPTZ
  updated_at    TIMESTAMPTZ
```

### Why the same role lives in two places

| Copy | Where | Who can write it | What reads it |
|---|---|---|---|
| Editable | `profiles.role` | An admin, via the ordinary API (`services/user.service.js#setUserRole()`) | A future admin "User Management" screen |
| Trusted | `auth.users.raw_app_meta_data ->> 'role'` | Nothing client-side, ever — only the `SECURITY DEFINER` trigger functions below | Every RLS policy (`is_admin()` / `is_super_admin()`) and `services/permissions.service.js#getUserRole()` |

A user can never write their own `app_metadata` directly — that requires the service-role key or a `SECURITY DEFINER` database function, never the anon/authenticated API. `profiles.role`, by contrast, sits behind ordinary RLS and would be self-editable without the trigger in the next section.

### Triggers

| Trigger | Fires on | Function | Purpose |
|---|---|---|---|
| `on_auth_user_created` | `AFTER INSERT ON auth.users` | `handle_new_user()` | Auto-creates the `profiles` row (`role = 'student'`) and seeds `app_metadata.role = 'student'`, so a fresh signup is never missing either copy. `SECURITY DEFINER` — writing `auth.users` requires it. |
| `trg_protect_profile_role` | `BEFORE UPDATE ON profiles` | `protect_profile_role()` | Silently reverts `role` to its previous value if the person making the change isn't already an admin — blocks self-promotion through a direct `profiles` update. Ordinary privilege, no `SECURITY DEFINER` needed. |
| `trg_sync_role_to_app_metadata` | `AFTER UPDATE OF role ON profiles` | `sync_role_to_app_metadata()` | Mirrors a legitimate (admin-made) role change into `auth.users.raw_app_meta_data`. `SECURITY DEFINER` for the same reason as `handle_new_user()`. |
| `trg_profiles_updated_at` | `BEFORE UPDATE ON profiles` | `set_updated_at()` (reused from `003`, not redefined) | Same pattern as every other table in this project. |

The current session's JWT is not retroactively rewritten by the sync trigger — a role change takes effect the next time that user's token refreshes or they sign in again, same as any JWT claim.

### Row Level Security

| Operation | Allowed for |
|-----------|-------------|
| SELECT | Own row, or admin (any row) |
| UPDATE | Own row (role changes silently blocked unless admin — see trigger table above), or admin (any row, any column) |
| INSERT | **Nobody, via the client API.** The only path that creates a row is `handle_new_user()`, which is `SECURITY DEFINER` and bypasses RLS entirely. |
| DELETE | **Nobody, via the client API.** `auth.users`' `ON DELETE CASCADE` removes the row automatically if the account itself is deleted via the Admin API. |

### Verified against a real Postgres instance

Every statement in `007` — table, indexes, all four triggers, all three policies — was run against a real local PostgreSQL 16 (with a minimal stand-in `auth` schema: `auth.users`, `auth.uid()`, `auth.jwt()`), twice in a row, with zero errors both times. A functional test suite then exercised: signup provisioning, a non-admin's self-promotion attempt (blocked, other fields still saved), row-visibility RLS for both a student and an admin, a legitimate admin-made role change (confirmed synced into `app_metadata`), the `role` `CHECK` constraint, and an anonymous `INSERT` attempt (rejected). All passed. See `scripts/test/00_stub_supabase_auth.sql` and `scripts/test/01_functional_tests.sql` — dev-only scripts, never run against a real Supabase project (they create a fake `auth` schema that would collide with the real one).

### Bootstrapping the first admin

`profiles_update_admin` requires an *existing* admin to promote anyone else — by design, there is no self-serve path to the admin role. The very first admin on a new project has to be set once, out of band, via the Supabase Dashboard (Authentication → Users → select the user → edit **App Metadata** → `{"role": "admin"}`) or the SQL Editor:

```sql
update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role":"admin"}'::jsonb
where email = 'the-first-admin@example.com';

update profiles set role = 'admin'
where id = (select id from auth.users where email = 'the-first-admin@example.com');
```

After that, every subsequent promotion can go through the ordinary admin UI / `setUserRole()` — the trigger keeps both copies in sync from then on.

---

## Resource Layer, Search & Stats Reconciliation (Milestone 3.3)

> **Naming note:** the "Schema overview (Milestone 3.3)" heading much
> further up this file predates this section and refers to different,
> already-shipped work (the `academic_years`/`semesters`/`subjects`
> schema and the `is_admin()` fix, migrations 003/004/007). This
> section is the *later* Milestone 3.3 — resource-layer reconciliation,
> per `ChE-Vault-Milestone-3_3-Architecture-Plan.md` — covering
> `008_config_consolidation.sql` through `010_vault_stats_rpc.sql`. The
> two aren't the same milestone; the number was reused. Left as-is
> rather than renumbering history.

`005_resource_architecture.sql` (Milestone 3.4A) shipped the real
`categories` / `resources` schema, but `resource.service.js`,
`search.service.js`, and `stats.service.js` were never updated to
match it, and the Admin/Vault UI never called any of them — see the
"Follow-up from Milestone 3.4A" note above. Milestone 3.3 is the
service/UI reconciliation pass:

| Area | What changed |
|---|---|
| `resource.service.js` | Rebuilt against `subject_id` / `category_id` / `storage_path` / `is_archive` / `is_active`. Now the single real data source for both the Admin Resource Manager and the student Vault. |
| `search.service.js` | Rebuilt against `resources_with_context` + the new `fts` column (`009_search_fts.sql`); also matches subject/category name via ILIKE — see that migration's header for why. |
| `stats.service.js` | `getVaultStats()` now calls the real `get_vault_stats()` RPC (`010_vault_stats_rpc.sql`) instead of an undefined function. |
| `academic.service.js` | Added `getAllSubjects()` (unfiltered, for the Subjects admin table) — the only new function; every existing export is untouched. |
| Admin UI | `AcademicYearsPanel.js`'s "Subjects" tab now calls the real service instead of local-state-only mutations (Academic Years / Semesters panels are unchanged — see the project root `README.md`'s Milestone 3.3 section for why those two are intentionally out of scope). |
| Categories | `Lab` → `Lab Reports` (`008_config_consolidation.sql`); Archive stays a flag, not a 7th category — see the architecture plan §6 for the full reasoning. |

No changes to `academic_years`, `semesters`, the core `resources`/`categories` table shapes, or any existing RLS policy — this milestone's database work is three small, additive migrations (008-010), not a schema rewrite.

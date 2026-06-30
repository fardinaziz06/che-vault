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

The `is_admin()` helper function is used by the RLS policies.
Make sure it exists in your Supabase project:

```sql
CREATE OR REPLACE FUNCTION is_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE AS $$
  SELECT (auth.jwt() -> 'app_metadata' ->> 'role') IN ('admin', 'super_admin')
$$;
```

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

**Categories are fixed.** The six rows (Books, Class Notes, Lab, CT Questions, Semester Questions, Provided Copies) are seeded once by the migration. There is no INSERT/UPDATE/DELETE RLS policy on `categories` at all, so the table cannot be modified through the anon/authenticated API regardless of role — this is the database-level guarantee that no add/remove functionality exists for categories.

**Archive is not a category.** It's represented on the resource itself: `is_archive BOOLEAN` + `archive_year SMALLINT`, with a CHECK constraint requiring both or neither to be set.

### Row Level Security (Milestone 3.4A)

| Table | SELECT | INSERT / UPDATE / DELETE |
|---|---|---|
| `categories` | Everyone (anon) | **None — no policy exists for any role.** |
| `resources` | Everyone (anon) | Admin / Super Admin (`is_admin()`) |

### Known follow-up (not part of this milestone)

`resource.service.js`, `search.service.js`, and `stats.service.js` were written before the `subjects`-based academic hierarchy existed and still reference a legacy `course_id` / `file_path` / `file_url` shape. They were intentionally **not modified** in this milestone (DB-architecture-only scope). A future milestone that implements the upload UI/service layer should update them to use `subject_id`, `storage_path`, and the other column names defined in `005_resource_architecture.sql`.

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

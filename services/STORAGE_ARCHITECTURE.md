# Storage Architecture for Academic Resources — Milestone 3.4B

This document covers the Supabase Storage backend added in Milestone
3.4B: the dedicated bucket, the folder structure, the Storage Service
API, file validation, and how it all stays in sync with the
`resources` table from Milestone 3.4A.

No UI was built in this milestone — no upload form, no admin pages,
no drag & drop. Everything below is backend service code, ready for a
future milestone to wire into a page.

## What was added

| File | Purpose |
|---|---|
| `config/storage.config.js` | Bucket name, folder-status segments, allowed extensions, MIME map, size limits. New file — `config/supabase.config.js` (Authentication milestone) is untouched. |
| `services/core/fileValidation.js` | Centralised, reusable file validation: extension, max size, empty files, invalid filenames. Pure functions, no Supabase calls. |
| `services/core/storagePaths.js` | Pure path builder/parser for the folder hierarchy. No Supabase calls. |
| `services/storage.service.js` | The Storage Service itself — rewritten/extended. All Supabase Storage calls live here. |
| `database/migrations/006_storage_architecture.sql` | Creates the bucket, the `is_super_admin()` helper, and Row Level Security on `storage.objects`. See `database/README.md`. |

`resource.service.js`, the Resource Database tables (migrations 003-005), Authentication, and Roles & Permissions were **not modified**.

## Folder structure

```
<academic-year-slug>/<semester-slug>/<subject-slug>/<current|archive>/<unique-file-name>
```

| Segment | Example | Built by |
|---|---|---|
| Academic Year | `year-2` | `academicYearSegment(yearNumber)` |
| Semester | `semester-3-odd` | `semesterSegment({ semesterNumber, semesterType })` |
| Subject | `fluid-mechanics-3f9a2b1c` | `subjectSegment({ id, name })` |
| Status | `current` or `archive` | `statusSegment(isArchive)` |
| File name | `lecture-1-intro-to-fluids_c0e0408b25.pdf` | `buildUniqueFileName(originalName)` |

Full example:

```
year-2/semester-3-odd/fluid-mechanics-3f9a2b1c/current/lecture-1-intro-to-fluids_c0e0408b25.pdf
```

### Why this shape

- **Human-readable.** Anyone browsing the bucket in the Supabase dashboard can immediately tell which year/semester/subject/status a file belongs to — unlike a flat `<uuid>.<ext>` scheme.
- **Scalable.** Nesting by year → semester → subject means no single folder ever has to hold the whole catalogue's files; it grows the same way the academic structure grows.
- **Collision-resistant.** The subject segment appends the first 8 hex characters of the subject's UUID, so two subjects with the same or similar name (even across different semesters) can never collide. The file name appends a short random suffix, so two uploads of a file with the same original name never collide either.
- **Stable.** A path is computed once, at upload time, and stored verbatim in `resources.storage_path`. Renaming a subject afterwards does **not** move already-uploaded files — paths are an immutable record of where a file lives, not a live reflection of current metadata. This avoids surprise mass-renames cascading through storage every time an admin tweaks a subject's name.
- **No Category folder.** The spec's folder structure is Year → Semester → Subject → Current/Archive only; `category_id` (Books / Class Notes / Lab / CT Questions / Semester Questions / Provided Copies) stays a database-only filtering dimension, not a physical subfolder. Mirroring every relational dimension in the file path would make the tree deeper without making it more useful — categories are for browsing/filtering in the UI, not for where bytes live on disk.

## Storage Service API (`services/storage.service.js`)

### Context & path preview (no file I/O)

| Function | Returns |
|---|---|
| `resolveSubjectContext(subjectId)` | `{ subject, semester, academicYear }` — resolves the Year/Semester/Subject chain for a subject. Read-only query against the existing Academic Database; does not modify it. |
| `previewResourceFolder(subjectId, { isArchive })` | `{ folder, context }` — the folder a resource *would* be stored under, with no upload. |
| `buildResourceStoragePath(context, fileName)` | Pure path string (re-exported from `services/core/storagePaths.js`). |
| `parseResourcePath(path)` | Decomposes a path back into its segments. |

### Upload / Replace

| Function | Behaviour |
|---|---|
| `uploadResourceFile(file, { subjectId or context, isArchive, resourceId })` | Validates the file, resolves/uses the Year/Semester/Subject context, builds a fresh unique path, uploads with `upsert: false`. If `resourceId` is given, syncs `resources.storage_path/file_name/file_type/file_size`. |
| `replaceResourceFile(path, file, { resourceId, requireExisting })` | Overwrites an existing object's *content* in place (`upsert: true`) — `storage_path` never changes. Fails with `not_found` if nothing exists at `path` (unless `requireExisting: false`). If `resourceId` is given, syncs `file_name/file_type/file_size` only. |

```js
import { uploadResourceFile } from '../../services/index.js';

const res = await uploadResourceFile(file, {
  subjectId: subject.id,
  isArchive: false,
  resourceId: existingResourceRow?.id, // optional — omit for a storage-only upload
});

if (res.success) {
  console.log(res.data.path, res.data.publicUrl, res.data.dbSynced);
}
```

### Archive / Restore / Move / Delete

| Function | Behaviour |
|---|---|
| `archiveResourceFile(currentPath, { archiveYear, resourceId })` | Moves a file from its `current` folder to its `archive` folder (same Year/Semester/Subject). Syncs `storage_path`, `is_archive: true`, `archive_year` when `resourceId` is given. |
| `restoreResourceFile(archivedPath, { resourceId })` | The inverse: `archive` → `current`. Syncs `storage_path`, `is_archive: false`, `archive_year: null`. |
| `moveResourceFile(fromPath, toPath)` | Low-level primitive the two functions above are built on. |
| `deleteResourceFile(path)` | Removes the storage object only. Deleting/updating the matching `resources` row is the caller's responsibility (e.g. `resource.service.js#deleteResource` in a future milestone) — this module does not modify that service. |

### Existence & metadata

| Function | Returns |
|---|---|
| `resourceFileExists(path)` | `boolean` |
| `getResourceFileMetadata(path)` | `{ name, id, sizeBytes, mimeType, lastModified, createdAt }` |
| `listResourceFiles(folder, { limit, offset })` | Raw storage entries for a folder — handy for a future "browse this subject's archive" admin view. |

### URLs

| Function | Notes |
|---|---|
| `getPublicUrl(bucket, path)` | Pure URL construction, no network call. Works for the `resources` bucket (public) or the `images` bucket. |
| `getSignedUrl(bucket, path, expiresInSeconds = 3600)` | Time-limited signed URL — already fully functional even though the bucket is currently public, so flipping to a private bucket later needs zero JS changes (see `006_storage_architecture.sql`'s private-bucket variant). |

### Database sync (Requirement #6)

`syncResourceRecord(resourceId, fields)` performs a whitelisted `UPDATE` against only `resources.storage_path / file_name / file_type / file_size / is_archive / archive_year`. Every mutating function above calls it automatically whenever `resourceId` is supplied; it's also exported directly for any caller that wants to control sync timing itself. It never writes `title`, `description`, `category_id`, `subject_id`, or `uploaded_by`, and never changes the table's structure.

### Legacy / unrelated (unchanged)

`uploadImage`, `deleteFile(bucket, path)`, and the original generic `getPublicUrl` / `getSignedUrl` signatures are preserved byte-for-byte from the Authentication milestone — they serve the separate `images` bucket (book covers, thumbnails) and are outside this milestone's scope.

## File validation (`services/core/fileValidation.js`)

`validateResourceFile(file, options?)` runs the full Milestone 3.4B pipeline and returns `{ valid, code, error, extension }`:

1. **Filename safety** — blank, too long (>180 chars), or containing unsafe/path-traversal characters → `invalid_filename`.
2. **Empty file** — `size <= 0` → `empty_file`.
3. **Max size** — over `MAX_RESOURCE_FILE_BYTES` (25 MB, matches the `resources.file_size` CHECK constraint) → `file_too_large`.
4. **Extension** — not in `pdf, docx, pptx, jpg, jpeg, png, zip` → `invalid_extension`.

It's a pure function — no Supabase calls — so it's reusable from a future upload form exactly as-is:

```js
import { validateResourceFile } from '../../services/core/fileValidation.js';

const { valid, error } = validateResourceFile(file);
if (!valid) return showFormError(error);
```

## Row Level Security

See `database/README.md` → "Storage Architecture (Milestone 3.4B)" and `database/migrations/006_storage_architecture.sql` for the full policy set and rationale. Summary:

| Role | Read | Upload | Replace | Delete |
|---|---|---|---|---|
| Student (and anonymous visitors) | ✅ | ❌ | ❌ | ❌ |
| Admin | ✅ | ✅ (`resources` bucket) | ✅ (`resources` bucket) | ✅ (`resources` bucket) |
| Super Admin | ✅ | ✅ (any bucket) | ✅ (any bucket) | ✅ (any bucket) |

## What this milestone intentionally does NOT include

- Upload UI, admin pages, or drag & drop — backend only.
- Changes to `resource.service.js`, `academic.service.js`, or any existing database table's schema.
- Changes to Authentication, Roles & Permissions, the Homepage, styling, or animations.

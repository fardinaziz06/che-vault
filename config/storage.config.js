/**
 * config/storage.config.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.4B — Storage Architecture for Academic Resources.
 *
 * Centralised configuration for the dedicated Supabase Storage bucket
 * that holds every academic resource file (PDF / DOC / DOCX / PPT /
 * PPTX / XLS / XLSX / ZIP / JPG / JPEG / PNG).
 *
 * WHY A SEPARATE FILE
 * ───────────────────
 * config/supabase.config.js already owns Auth + the legacy bucket /
 * MIME map from the Authentication milestone. Rather than editing
 * that file (out of scope for this milestone), every new Storage
 * Architecture constant lives here. The bucket *name* itself is still
 * read from supabase.config.js (`STORAGE_BUCKETS.RESOURCES`) so there
 * remains exactly one source of truth for it.
 *
 * STORAGE STRUCTURE
 * ──────────────────
 * Migration 026 separates logical Vault folders from physical Storage paths.
 * Existing objects keep their legacy year/semester/subject paths; new uploads
 * use a category/year/semester/folder-aware path. See
 * services/core/storagePaths.js and services/STORAGE_ARCHITECTURE.md.
 * ─────────────────────────────────────────────────────────────────
 */

import { STORAGE_BUCKETS } from './supabase.config.js';

// ─── Bucket ────────────────────────────────────────────────────────

/**
 * The single dedicated bucket for every academic resource file.
 * Re-exports the name already reserved in config/supabase.config.js.
 */
export const ACADEMIC_RESOURCES_BUCKET = STORAGE_BUCKETS.RESOURCES; // 'resources'

// ─── Folder structure ─────────────────────────────────────────────

/**
 * Status path segments retained for Storage-path compatibility.
 * The new Vault archive is a logical batch snapshot; it does not require
 * physically moving the stored object into an `archive` directory.
 * @readonly
 */
export const RESOURCE_STATUS_SEGMENTS = Object.freeze({
  CURRENT: 'current',
  ARCHIVE: 'archive',
});

export const RESOURCE_STATUS_LIST = Object.freeze(Object.values(RESOURCE_STATUS_SEGMENTS));

// ─── Allowed file types ───────────────────────────────────────────

/**
 * Centralised allow-list for academic resource uploads.
 *
 * Milestone 3.3 (§2.3 file-type consolidation): this is now the ONE
 * canonical list, matching the widest of the four lists that used to
 * disagree — the `resources.file_type` CHECK constraint (migration
 * 005). config/app.config.js re-exports this same array instead of
 * keeping its own copy; the storage bucket's `allowed_mime_types`
 * (migration 006/008) and UploadResourceDialog.js's
 * SUPPORTED_RESOURCE_EXTENSIONS both derive from it too — the latter
 * as a prop passed down from pages/admin/AdminResourcesPage.js rather
 * than a direct import, so that dialog stays content-agnostic (see
 * its own header) — so there is exactly one place to add a future
 * file type.
 * @readonly
 */
export const ALLOWED_RESOURCE_EXTENSIONS = Object.freeze([
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'zip', 'jpg', 'jpeg', 'png',
]);

/**
 * Extension → acceptable MIME type(s). Used only as soft/informative
 * metadata (e.g. the `contentType` passed to Supabase Storage on
 * upload) — never as a hard validation gate, since browsers are
 * inconsistent about populating File#type for office documents.
 * @readonly
 */
export const EXTENSION_MIME_MAP = Object.freeze({
  pdf:  ['application/pdf'],
  doc:  ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ppt:  ['application/vnd.ms-powerpoint'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  xls:  ['application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  zip:  ['application/zip', 'application/x-zip-compressed'],
});

// ─── Academic resource settings ───────────────────────────────────

/**
 * Academic resource file size is intentionally not capped by the frontend.
 * Supabase Storage's global/bucket file-size setting is the authoritative
 * maximum for this bucket. Keep other asset buckets' explicit limits below.
 */
/** Defensive ceiling on file *name* length (not path length). */
export const MAX_FILENAME_LENGTH = 180;

// ─── Gallery (Sprint 3 Phase 3B — Media Uploads + External Links) ──
//
// Same "constant lives here, bucket *name* stays sourced from
// supabase.config.js" split as the Academic Resources section above.
// The `gallery` bucket itself (public, 100 MB object limit, image +
// video MIME allow-list) was created in migration 015 and is treated
// as already-final infrastructure this phase must not touch — the
// three constants below are this app's own copy of those same
// numbers/lists, kept in lockstep with the migration by hand (there's
// no runtime introspection of a bucket's own config), not a way to
// change what the bucket itself enforces.

/** Re-exports the name already reserved in config/supabase.config.js — one source of truth, same precedent as ACADEMIC_RESOURCES_BUCKET above. */
export const GALLERY_BUCKET = STORAGE_BUCKETS.GALLERY; // 'gallery'

/**
 * Extensions gallery.service.js#addGalleryImage() accepts, matching
 * migration 015's bucket-level `allowed_mime_types` image entries.
 * @readonly
 */
export const ALLOWED_GALLERY_IMAGE_EXTENSIONS = Object.freeze(['jpg', 'jpeg', 'png', 'webp', 'gif']);

/**
 * Extensions gallery.service.js#addGalleryVideo() accepts, matching
 * migration 015's bucket-level `allowed_mime_types` video entries.
 * @readonly
 */
export const ALLOWED_GALLERY_VIDEO_EXTENSIONS = Object.freeze(['mp4', 'mov', 'webm']);

/** Same soft/informative role as EXTENSION_MIME_MAP above — the `contentType` handed to Supabase Storage on upload, not a validation gate. @readonly */
export const GALLERY_EXTENSION_MIME_MAP = Object.freeze({
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  webp: ['image/webp'],
  gif:  ['image/gif'],
  mp4:  ['video/mp4'],
  mov:  ['video/quicktime'],
  webm: ['video/webm'],
});

/**
 * Max Gallery upload size in bytes — 100 MB, matching migration 015's
 * bucket-level `file_size_limit` (104857600 bytes) exactly. Kept as
 * its own constant because the Gallery bucket has a separate local cap.
 */
export const MAX_GALLERY_FILE_BYTES = 100 * 1024 * 1024;

// ─── Branding (Admin Settings — Department Logo / Banner) ─────────
//
// Same split as Gallery above: the `branding` bucket itself (public,
// 5 MB object limit, 3-type static-image MIME allow-list) was created
// in migration 016, and the constants below are this app's own copy
// of those same numbers, kept in lockstep by hand.

/** Re-exports the name already reserved in config/supabase.config.js — one source of truth, same precedent as ACADEMIC_RESOURCES_BUCKET/GALLERY_BUCKET above. */
export const BRANDING_BUCKET = STORAGE_BUCKETS.BRANDING; // 'branding'

/**
 * Extensions settings.service.js accepts for the Department Logo and
 * Banner, matching migration 016's bucket-level `allowed_mime_types`.
 * No `gif` here (unlike the Gallery image list above) — an animated
 * logo/banner doesn't fit department branding use.
 * @readonly
 */
export const ALLOWED_BRANDING_EXTENSIONS = Object.freeze(['jpg', 'jpeg', 'png', 'webp']);

/** Same soft/informative role as EXTENSION_MIME_MAP above. @readonly */
export const BRANDING_EXTENSION_MIME_MAP = Object.freeze({
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  webp: ['image/webp'],
});

/**
 * Max branding upload size in bytes — 5 MB, matching migration 016's
 * bucket-level `file_size_limit` (5242880 bytes) exactly. Deliberately
 * far smaller than MAX_GALLERY_FILE_BYTES: a
 * logo/banner is a small site-chrome image, not a document or video.
 */
export const MAX_BRANDING_FILE_BYTES = 5 * 1024 * 1024;

// ─── Student Avatars (FINAL PRE-LAUNCH FIX — self-service upload) ─
//
// Same split as Branding above: the `student-avatars` bucket itself
// (public, 5 MB object limit, 3-type static-image MIME allow-list,
// one auth.uid()-scoped folder per uploader) was created in migration
// 018, and the constants below are this app's own copy of those same
// numbers, kept in lockstep by hand. See that migration's header for
// why this is a bucket of its own rather than reusing 'branding' or
// the never-provisioned 'images' bucket reference.

/** Re-exports the name already reserved in config/supabase.config.js — one source of truth, same precedent as the buckets above. */
export const STUDENT_AVATARS_BUCKET = STORAGE_BUCKETS.STUDENT_AVATARS; // 'student-avatars'

/**
 * Extensions students.service.js accepts for a self-uploaded profile
 * photo, matching migration 018's bucket-level `allowed_mime_types`
 * and this phase's own brief ("Upload PNG/JPG/JPEG/WebP"). No `gif`,
 * same reasoning ALLOWED_BRANDING_EXTENSIONS already gives.
 * @readonly
 */
export const ALLOWED_STUDENT_AVATAR_EXTENSIONS = Object.freeze(['jpg', 'jpeg', 'png', 'webp']);

/** Same soft/informative role as EXTENSION_MIME_MAP above. @readonly */
export const STUDENT_AVATAR_EXTENSION_MIME_MAP = Object.freeze({
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  webp: ['image/webp'],
});

/**
 * Max student avatar upload size in bytes — 5 MB, matching migration
 * 018's bucket-level `file_size_limit` (5242880 bytes) exactly. A
 * "reasonable maximum" (this phase's own brief) for a single profile
 * photo, same figure and reasoning as MAX_BRANDING_FILE_BYTES.
 */
export const MAX_STUDENT_AVATAR_FILE_BYTES = 5 * 1024 * 1024;

// ─── Teacher Photos (FINAL PRE-LAUNCH FIX — Admin upload) ─────────
//
// Same split again: the `teacher-photos` bucket itself (public, 5 MB
// object limit, 3-type static-image MIME allow-list, Admin/Super
// Admin write only — no self-service concept, matching
// department_teachers having none) was created in migration 018.

/** Re-exports the name already reserved in config/supabase.config.js — one source of truth, same precedent as the buckets above. */
export const TEACHER_PHOTOS_BUCKET = STORAGE_BUCKETS.TEACHER_PHOTOS; // 'teacher-photos'

/**
 * Extensions teachers.service.js accepts for a teacher photo,
 * matching migration 018's bucket-level `allowed_mime_types`. Same
 * list as ALLOWED_STUDENT_AVATAR_EXTENSIONS — both buckets hold the
 * same kind of asset (a single headshot-style photo) — kept as its
 * own constant rather than reused directly so each bucket's allow-
 * list can change independently later without touching the other.
 * @readonly
 */
export const ALLOWED_TEACHER_PHOTO_EXTENSIONS = Object.freeze(['jpg', 'jpeg', 'png', 'webp']);

/** Same soft/informative role as EXTENSION_MIME_MAP above. @readonly */
export const TEACHER_PHOTO_EXTENSION_MIME_MAP = Object.freeze({
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  webp: ['image/webp'],
});

/** Max teacher photo upload size in bytes — 5 MB, matching migration 018's bucket-level `file_size_limit` exactly. Same figure/reasoning as MAX_STUDENT_AVATAR_FILE_BYTES. */
export const MAX_TEACHER_PHOTO_FILE_BYTES = 5 * 1024 * 1024;

// ─── Alumni Photos (Alumni Directory — Admin upload) ──────────────
//
// Mirrors the Teacher Photos block above one-for-one: the
// `alumni-photos` bucket (public, 5 MB object limit, 3-type
// static-image MIME allow-list, Admin/Super Admin write only) was
// created in migration 024. Kept as its own constants — not reusing
// the teacher ones — so each bucket's rules can change independently.

/** Re-exports the name reserved in config/supabase.config.js — one source of truth. */
export const ALUMNI_PHOTOS_BUCKET = STORAGE_BUCKETS.ALUMNI_PHOTOS; // 'alumni-photos'

/** Extensions alumni.service.js / the Alumni form accept for a photo, matching migration 024's bucket `allowed_mime_types`. @readonly */
export const ALLOWED_ALUMNI_PHOTO_EXTENSIONS = Object.freeze(['jpg', 'jpeg', 'png', 'webp']);

/** Same soft/informative role as EXTENSION_MIME_MAP above. @readonly */
export const ALUMNI_PHOTO_EXTENSION_MIME_MAP = Object.freeze({
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  webp: ['image/webp'],
});

/** Max alumni photo upload size in bytes — 5 MB, matching migration 024's bucket-level `file_size_limit` exactly. */
export const MAX_ALUMNI_PHOTO_FILE_BYTES = 5 * 1024 * 1024;

export default {
  ACADEMIC_RESOURCES_BUCKET,
  RESOURCE_STATUS_SEGMENTS,
  RESOURCE_STATUS_LIST,
  ALLOWED_RESOURCE_EXTENSIONS,
  EXTENSION_MIME_MAP,
  MAX_FILENAME_LENGTH,
  GALLERY_BUCKET,
  ALLOWED_GALLERY_IMAGE_EXTENSIONS,
  ALLOWED_GALLERY_VIDEO_EXTENSIONS,
  GALLERY_EXTENSION_MIME_MAP,
  MAX_GALLERY_FILE_BYTES,
  BRANDING_BUCKET,
  ALLOWED_BRANDING_EXTENSIONS,
  BRANDING_EXTENSION_MIME_MAP,
  MAX_BRANDING_FILE_BYTES,
  STUDENT_AVATARS_BUCKET,
  ALLOWED_STUDENT_AVATAR_EXTENSIONS,
  STUDENT_AVATAR_EXTENSION_MIME_MAP,
  MAX_STUDENT_AVATAR_FILE_BYTES,
  TEACHER_PHOTOS_BUCKET,
  ALLOWED_TEACHER_PHOTO_EXTENSIONS,
  TEACHER_PHOTO_EXTENSION_MIME_MAP,
  MAX_TEACHER_PHOTO_FILE_BYTES,
  ALUMNI_PHOTOS_BUCKET,
  ALLOWED_ALUMNI_PHOTO_EXTENSIONS,
  ALUMNI_PHOTO_EXTENSION_MIME_MAP,
  MAX_ALUMNI_PHOTO_FILE_BYTES,
};

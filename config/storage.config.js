/**
 * config/storage.config.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.4B — Storage Architecture for Academic Resources.
 *
 * Centralised configuration for the dedicated Supabase Storage bucket
 * that holds every academic resource file (PDF / DOCX / PPTX / ZIP /
 * JPG / JPEG / PNG).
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
 * FOLDER STRUCTURE
 * ─────────────────
 * Every academic resource is stored at:
 *
 *   <academic-year-slug>/<semester-slug>/<subject-slug>/<status>/<file>
 *
 *   e.g. year-1/semester-1-odd/fluid-mechanics-3f9a2b1c/current/lecture-1_7gk2p1.pdf
 *
 * See services/core/storagePaths.js for the path-building logic and
 * services/STORAGE_ARCHITECTURE.md for the full design write-up.
 * ─────────────────────────────────────────────────────────────────
 */

import { STORAGE_BUCKETS, MAX_UPLOAD_BYTES } from './supabase.config.js';

// ─── Bucket ────────────────────────────────────────────────────────

/**
 * The single dedicated bucket for every academic resource file.
 * Re-exports the name already reserved in config/supabase.config.js.
 */
export const ACADEMIC_RESOURCES_BUCKET = STORAGE_BUCKETS.RESOURCES; // 'resources'

// ─── Folder structure ─────────────────────────────────────────────

/**
 * The two terminal folders under every Subject.
 * "Current" holds live/active resources; "Archive" holds past-year
 * resources (paired with resources.is_archive / resources.archive_year).
 * @readonly
 */
export const RESOURCE_STATUS_SEGMENTS = Object.freeze({
  CURRENT: 'current',
  ARCHIVE: 'archive',
});

export const RESOURCE_STATUS_LIST = Object.freeze(Object.values(RESOURCE_STATUS_SEGMENTS));

// ─── Allowed file types ───────────────────────────────────────────

/**
 * Centralised allow-list for academic resource uploads, per the
 * Milestone 3.4B spec. Intentionally narrower than the legacy
 * APP_CONFIG.allowedUploadExtensions / resources.file_type CHECK
 * constraint (both of which also allow doc/ppt/xls/xlsx) — those are
 * left untouched; this list is the authoritative one for anything
 * that calls services/core/fileValidation.js.
 * @readonly
 */
export const ALLOWED_RESOURCE_EXTENSIONS = Object.freeze([
  'pdf', 'docx', 'pptx', 'jpg', 'jpeg', 'png', 'zip',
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
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  pptx: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  jpg:  ['image/jpeg'],
  jpeg: ['image/jpeg'],
  png:  ['image/png'],
  zip:  ['application/zip', 'application/x-zip-compressed'],
});

// ─── Limits ────────────────────────────────────────────────────────

/**
 * Max upload size in bytes. Reuses MAX_UPLOAD_BYTES (25 MB) from
 * supabase.config.js so the app config, the Storage Service, and the
 * `resources.file_size` CHECK constraint (26214400 bytes) all agree.
 */
export const MAX_RESOURCE_FILE_BYTES = MAX_UPLOAD_BYTES;

/** Defensive ceiling on file *name* length (not path length). */
export const MAX_FILENAME_LENGTH = 180;

export default {
  ACADEMIC_RESOURCES_BUCKET,
  RESOURCE_STATUS_SEGMENTS,
  RESOURCE_STATUS_LIST,
  ALLOWED_RESOURCE_EXTENSIONS,
  EXTENSION_MIME_MAP,
  MAX_RESOURCE_FILE_BYTES,
  MAX_FILENAME_LENGTH,
};

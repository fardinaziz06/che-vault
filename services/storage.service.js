/**
 * services/storage.service.js
 * ─────────────────────────────────────────────────────────────────
 * Storage Service — manages all file operations via Supabase Storage.
 *
 * Milestone 3.4B — Storage Architecture for Academic Resources.
 * This milestone replaces the flat `<semesterId>/<courseId>/<uuid>.ext`
 * scheme from the Authentication-era stub with the full
 * Academic Year → Semester → Subject → Current/Archive hierarchy that
 * matches the `resources` table built in Milestone 3.4A
 * (database/migrations/005_resource_architecture.sql).
 *
 * See also:
 *   • services/STORAGE_ARCHITECTURE.md   – full design write-up
 *   • database/migrations/006_storage_architecture.sql – bucket + RLS
 *   • config/storage.config.js           – bucket name, allow-lists, limits
 *   • services/core/storagePaths.js      – pure path builder/parser
 *   • services/core/fileValidation.js    – centralised file validation
 *
 * Design decisions
 * ────────────────
 *   • Every academic resource file lives in ONE dedicated bucket
 *     (config/storage.config.js#ACADEMIC_RESOURCES_BUCKET, currently
 *     'resources' — the same name already reserved in
 *     config/supabase.config.js#STORAGE_BUCKETS.RESOURCES).
 *   • Paths are human-readable and deterministic:
 *       <year>/<semester>/<subject>/<current|archive>/<file>
 *     letting an admin browse the bucket directly and immediately
 *     understand where any file lives.
 *   • Every function returns a ServiceResponse for consistent error
 *     handling across the codebase (services/core/apiClient.js).
 *   • `resourceId` is an OPTIONAL parameter accepted by every mutating
 *     function below. When provided, the matching `resources` row's
 *     storage-tracking columns (storage_path / file_name / file_type /
 *     file_size / is_archive / archive_year) are kept in sync via
 *     syncResourceRecord() — Requirement #6 ("keep every storage path
 *     synchronized with the Resources table"). This module never
 *     touches any other resources column (title, description,
 *     category_id, subject_id, uploaded_by, ...) and never alters the
 *     table's structure — only services/core/apiClient.js-style DML
 *     through the existing admin-write RLS policy from Milestone 3.4A.
 *   • resource.service.js, the Resource Database (migrations 003-005),
 *     Authentication, and Roles & Permissions are intentionally NOT
 *     modified by this milestone — see the project root README.md.
 *
 * Covered operations
 * ──────────────────
 *   Academic resource files (the 'resources' bucket):
 *     resolveSubjectContext   – Year/Semester/Subject lookup for a subjectId
 *     buildResourceStoragePath / previewResourceFolder – path preview, no I/O
 *     uploadResourceFile      – upload a new PDF/DOCX/PPTX/ZIP/JPG/JPEG/PNG
 *     replaceResourceFile     – overwrite an existing file's content in place
 *     moveResourceFile        – low-level move within the bucket
 *     archiveResourceFile     – move current → archive (+ DB sync)
 *     restoreResourceFile     – move archive → current (+ DB sync)
 *     deleteResourceFile      – remove a file from storage
 *     resourceFileExists      – existence check
 *     getResourceFileMetadata – size / mime / timestamps
 *     listResourceFiles       – list a folder's contents
 *     syncResourceRecord      – low-level resources-table sync primitive
 *
 *   Legacy / unrelated (unchanged from the Authentication milestone):
 *     uploadImage   – book covers / thumbnails, the separate 'images' bucket
 *     deleteFile    – generic bucket+path delete (works for either bucket)
 *     getPublicUrl  – generic bucket+path public URL resolver
 *     getSignedUrl  – generic bucket+path signed URL resolver
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import {
  STORAGE_BUCKETS,
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
} from '../config/supabase.config.js';
import {
  ACADEMIC_RESOURCES_BUCKET,
  RESOURCE_STATUS_SEGMENTS,
} from '../config/storage.config.js';
import { validateResourceFile, VALIDATION_ERROR_CODES } from './core/fileValidation.js';
import {
  buildResourceFolder,
  buildResourcePath,
  buildUniqueFileName,
  parseResourcePath,
} from './core/storagePaths.js';
import { logger } from '../utils/logger.js';

const SERVICE = 'storage.service';

// Re-exported for convenience so callers don't need to reach into
// services/core/*.js directly for the common cases.
export { validateResourceFile, VALIDATION_ERROR_CODES };
export { buildResourcePath as buildResourceStoragePath, parseResourcePath };
export { RESOURCE_STATUS_SEGMENTS };

// ═══════════════════════════════════════════════════════════════════
// ACADEMIC RESOURCE FILES — Year → Semester → Subject → Current/Archive
// ═══════════════════════════════════════════════════════════════════

// ─── Context resolution ───────────────────────────────────────────

/**
 * Resolves a subjectId into the full Academic Year / Semester /
 * Subject context the path builder needs. Read-only — does not
 * modify the Academic Database (migration 003).
 *
 * @param {string} subjectId
 * @returns {Promise<ServiceResponse>}
 *   data: {
 *     subject:      { id, name, subjectCode },
 *     semester:      { id, semesterNumber, semesterType, label },
 *     academicYear:  { id, yearNumber, label },
 *   }
 */
export async function resolveSubjectContext(subjectId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.resolveSubjectContext`, null);
  if (!subjectId) return fail('subjectId is required.');

  const result = await serviceCall(
    () => client
      .from('subjects')
      .select(`
        id, name, subject_code, semester_id,
        semesters (
          id, semester_number, semester_type, label, academic_year_id,
          academic_years ( id, year_number, label )
        )
      `)
      .eq('id', subjectId)
      .single(),
    `${SERVICE}.resolveSubjectContext`
  );
  if (!result.success) return result;

  const row = result.data;
  const semester = row?.semesters;
  const academicYear = semester?.academic_years;

  if (!semester || !academicYear) {
    return fail(
      'Subject is missing its semester/academic-year chain — check the subjects/semesters data.',
      'broken_chain'
    );
  }

  return ok({
    subject: { id: row.id, name: row.name, subjectCode: row.subject_code },
    semester: {
      id: semester.id,
      semesterNumber: semester.semester_number,
      semesterType: semester.semester_type,
      label: semester.label,
    },
    academicYear: { id: academicYear.id, yearNumber: academicYear.year_number, label: academicYear.label },
  });
}

// ─── Path preview (no network call) ───────────────────────────────

/**
 * Preview the folder a resource would be stored under, without
 * uploading anything. Handy for a future admin UI that wants to show
 * "this will be stored under .../current/" before the user picks a file.
 *
 * @param {string} subjectId
 * @param {{ isArchive?: boolean }} [options]
 * @returns {Promise<ServiceResponse>} data: { folder: string, context }
 */
export async function previewResourceFolder(subjectId, { isArchive = false } = {}) {
  const ctxResult = await resolveSubjectContext(subjectId);
  if (!ctxResult.success) return ctxResult;

  const folder = buildResourceFolder({ ...ctxResult.data, isArchive });
  return ok({ folder, context: ctxResult.data });
}

// ─── Upload ────────────────────────────────────────────────────────

/**
 * Upload a NEW academic resource file into the correct
 * Year → Semester → Subject → Current/Archive folder.
 *
 * Either `subjectId` (the service resolves the chain itself) or a
 * pre-resolved `context` (the shape returned by resolveSubjectContext)
 * must be provided — pass `context` when the caller already has it
 * loaded, to skip an extra round trip.
 *
 * @param {File} file
 * @param {object} options
 * @param {string} [options.subjectId]
 * @param {object} [options.context]    – pre-resolved { subject, semester, academicYear }
 * @param {boolean} [options.isArchive=false]
 * @param {string} [options.resourceId] – if given, the matching `resources` row is synced (Requirement #6)
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize, dbSynced }
 *
 * @example
 * const res = await uploadResourceFile(file, { subjectId: 'uuid', isArchive: false });
 * if (res.success) console.log(res.data.path, res.data.publicUrl);
 */
export async function uploadResourceFile(file, { subjectId, context = null, isArchive = false, resourceId = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadResourceFile`, null);

  const validation = validateResourceFile(file);
  if (!validation.valid) return fail(validation.error, validation.code);

  let resolvedContext = context;
  if (!resolvedContext) {
    if (!subjectId) return fail('Either options.subjectId or options.context is required.');
    const ctxResult = await resolveSubjectContext(subjectId);
    if (!ctxResult.success) return ctxResult;
    resolvedContext = ctxResult.data;
  }

  const uniqueFileName = buildUniqueFileName(file.name);
  const path = buildResourcePath({ ...resolvedContext, isArchive }, uniqueFileName);

  logger.info(`[${SERVICE}.uploadResourceFile] Uploading → ${ACADEMIC_RESOURCES_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadResourceFile`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, ACADEMIC_RESOURCES_BUCKET, path);
  const fileMeta = { path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size };

  return _maybeSyncAndReturn(fileMeta, resourceId, {
    storage_path: path,
    file_name: file.name,
    file_type: validation.extension,
    file_size: file.size,
  });
}

// ─── Replace ───────────────────────────────────────────────────────

/**
 * Replace the CONTENT of an EXISTING resource file at the same path
 * (e.g. an admin re-uploads a corrected PDF for the same resource).
 * storage_path never changes — only the bytes, and (optionally) the
 * synced file_name/file_type/file_size on the resources row.
 *
 * Fails with code 'not_found' if no file currently exists at `path`,
 * unless `requireExisting` is set to false.
 *
 * @param {string} path
 * @param {File} file
 * @param {{ resourceId?: string, requireExisting?: boolean }} [options]
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize, dbSynced }
 */
export async function replaceResourceFile(path, file, { resourceId = null, requireExisting = true } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.replaceResourceFile`, null);
  if (!path) return fail('path is required.');

  const validation = validateResourceFile(file);
  if (!validation.valid) return fail(validation.error, validation.code);

  if (requireExisting) {
    const existsResult = await resourceFileExists(path);
    if (!existsResult.success) return existsResult;
    if (!existsResult.data) {
      return fail('No existing file found at the given path to replace. Use uploadResourceFile() to create a new one.', 'not_found');
    }
  }

  logger.info(`[${SERVICE}.replaceResourceFile] Replacing → ${ACADEMIC_RESOURCES_BUCKET}/${path}`);

  const result = await serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: true, // replace = overwrite the existing object in place
      contentType: file.type || undefined,
    }),
    `${SERVICE}.replaceResourceFile`
  );
  if (!result.success) return result;

  const publicUrl = _resolvePublicUrl(client, ACADEMIC_RESOURCES_BUCKET, path);
  const fileMeta = { path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size };

  return _maybeSyncAndReturn(fileMeta, resourceId, {
    file_name: file.name,
    file_type: validation.extension,
    file_size: file.size,
    // storage_path intentionally omitted — same physical slot.
  });
}

// ─── Move / Archive / Restore ─────────────────────────────────────

/**
 * Low-level move within the academic resources bucket.
 * @param {string} fromPath
 * @param {string} toPath
 * @returns {Promise<ServiceResponse>}
 */
export async function moveResourceFile(fromPath, toPath) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.moveResourceFile`, null);
  if (!fromPath || !toPath) return fail('Both fromPath and toPath are required.');

  logger.info(`[${SERVICE}.moveResourceFile] ${fromPath} → ${toPath}`);

  return serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).move(fromPath, toPath),
    `${SERVICE}.moveResourceFile`
  );
}

/**
 * Move a resource from its "current" folder to its "archive" folder
 * (same Year/Semester/Subject) and keep resources.storage_path /
 * is_archive / archive_year in sync when resourceId is given.
 *
 * @param {string} currentPath  – an existing path inside a "current" folder
 * @param {{ archiveYear: number, resourceId?: string }} options
 * @returns {Promise<ServiceResponse>} data: { path, dbSynced }
 */
export async function archiveResourceFile(currentPath, { archiveYear, resourceId = null } = {}) {
  if (!archiveYear) return fail('archiveYear is required to archive a resource.');

  const parsed = parseResourcePath(currentPath);
  if (!parsed || parsed.status !== RESOURCE_STATUS_SEGMENTS.CURRENT) {
    return fail('currentPath does not look like a recognised path inside a "current" folder.');
  }

  const newPath = [
    parsed.academicYearSegment,
    parsed.semesterSegment,
    parsed.subjectSegment,
    RESOURCE_STATUS_SEGMENTS.ARCHIVE,
    parsed.fileName,
  ].join('/');

  const moveResult = await moveResourceFile(currentPath, newPath);
  if (!moveResult.success) return moveResult;

  return _maybeSyncAndReturn({ path: newPath }, resourceId, {
    storage_path: newPath,
    is_archive: true,
    archive_year: archiveYear,
  });
}

/**
 * Move a resource from its "archive" folder back to its "current"
 * folder and keep resources.storage_path / is_archive / archive_year
 * in sync when resourceId is given.
 *
 * @param {string} archivedPath – an existing path inside an "archive" folder
 * @param {{ resourceId?: string }} [options]
 * @returns {Promise<ServiceResponse>} data: { path, dbSynced }
 */
export async function restoreResourceFile(archivedPath, { resourceId = null } = {}) {
  const parsed = parseResourcePath(archivedPath);
  if (!parsed || parsed.status !== RESOURCE_STATUS_SEGMENTS.ARCHIVE) {
    return fail('archivedPath does not look like a recognised path inside an "archive" folder.');
  }

  const newPath = [
    parsed.academicYearSegment,
    parsed.semesterSegment,
    parsed.subjectSegment,
    RESOURCE_STATUS_SEGMENTS.CURRENT,
    parsed.fileName,
  ].join('/');

  const moveResult = await moveResourceFile(archivedPath, newPath);
  if (!moveResult.success) return moveResult;

  return _maybeSyncAndReturn({ path: newPath }, resourceId, {
    storage_path: newPath,
    is_archive: false,
    archive_year: null,
  });
}

// ─── Delete ────────────────────────────────────────────────────────

/**
 * Delete an academic resource file from storage.
 *
 * Note: this only removes the storage object. Deleting (or updating)
 * the matching `resources` row is the caller's responsibility — e.g.
 * via resource.service.js#deleteResource — since this milestone does
 * not modify the Resource Database service layer.
 *
 * @param {string} path
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteResourceFile(path) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteResourceFile`, null);
  if (!path) return fail('path is required.');

  logger.info(`[${SERVICE}.deleteResourceFile] Deleting → ${ACADEMIC_RESOURCES_BUCKET}/${path}`);

  const result = await serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).remove([path]),
    `${SERVICE}.deleteResourceFile`
  );

  // Supabase Storage's remove() doesn't error on a path that's already
  // missing — with no "stat" endpoint (see resourceFileExists() below),
  // it resolves with { data: [], error: null }, the same shape as any
  // other successful call, just with nothing in the removed-objects
  // list. Left unchecked, that reads as "Storage delete succeeded" to
  // every caller (deleteResourceCompletely() in resource.service.js
  // included), which would then go on to delete the DB row too —
  // quietly finishing off an already-broken reference instead of
  // surfacing that the file was never there to delete.
  if (result.success && (!result.data || result.data.length === 0)) {
    logger.warn(`[${SERVICE}.deleteResourceFile] No object found at "${path}" — nothing was deleted.`);
    return fail('The file was not found in Storage — it may have already been removed.', 'not_found');
  }

  return result;
}

// ─── Existence & metadata ──────────────────────────────────────────

/**
 * Splits a storage path into its parent folder and file name.
 * @param {string} path
 * @returns {{ folder: string, fileName: string }}
 */
function _splitPath(path) {
  const lastSlash = path.lastIndexOf('/');
  return {
    folder: lastSlash >= 0 ? path.slice(0, lastSlash) : '',
    fileName: lastSlash >= 0 ? path.slice(lastSlash + 1) : path,
  };
}

/**
 * Checks whether a file currently exists at `path` in the academic
 * resources bucket. Supabase Storage has no direct "stat" endpoint,
 * so this lists the parent folder filtered by file name and confirms
 * an exact match — `search` alone is not trusted as exact-match.
 *
 * @param {string} path
 * @returns {Promise<ServiceResponse>} data: boolean
 */
export async function resourceFileExists(path) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.resourceFileExists`, false);
  if (!path) return fail('path is required.');

  const { folder, fileName } = _splitPath(path);

  const listResult = await serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).list(folder, { search: fileName, limit: 100 }),
    `${SERVICE}.resourceFileExists`
  );
  if (!listResult.success) return listResult;

  const found = Array.isArray(listResult.data) && listResult.data.some((item) => item.name === fileName);
  return ok(found);
}

/**
 * Retrieves metadata for a file already in storage.
 *
 * @param {string} path
 * @returns {Promise<ServiceResponse>}
 *   data: { name, id, sizeBytes, mimeType, lastModified, createdAt } | null
 */
export async function getResourceFileMetadata(path) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getResourceFileMetadata`, null);
  if (!path) return fail('path is required.');

  const { folder, fileName } = _splitPath(path);

  const listResult = await serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).list(folder, { search: fileName, limit: 100 }),
    `${SERVICE}.getResourceFileMetadata`
  );
  if (!listResult.success) return listResult;

  const entry = Array.isArray(listResult.data) ? listResult.data.find((item) => item.name === fileName) : null;
  if (!entry) return fail('File not found at the given path.', 'not_found');

  return ok({
    name: entry.name,
    id: entry.id ?? null,
    sizeBytes: entry.metadata?.size ?? null,
    mimeType: entry.metadata?.mimetype ?? null,
    lastModified: entry.updated_at ?? entry.created_at ?? null,
    createdAt: entry.created_at ?? null,
  });
}

/**
 * Lists the contents of a folder inside the academic resources bucket.
 * Pass a folder from buildResourceFolder()/previewResourceFolder() to
 * browse a Subject's "current" or "archive" contents.
 *
 * @param {string} [folder='']
 * @param {{ limit?: number, offset?: number }} [options]
 * @returns {Promise<ServiceResponse>} data: storage object entries
 */
export async function listResourceFiles(folder = '', { limit = 100, offset = 0 } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.listResourceFiles`);

  return serviceCall(
    () => client.storage.from(ACADEMIC_RESOURCES_BUCKET).list(folder, {
      limit,
      offset,
      sortBy: { column: 'name', order: 'asc' },
    }),
    `${SERVICE}.listResourceFiles`
  );
}

// ─── Resources-table sync (Requirement #6) ────────────────────────

/** Columns this module is allowed to write — storage bookkeeping only. */
const RESOURCE_SYNC_FIELDS = ['storage_path', 'file_name', 'file_type', 'file_size', 'is_archive', 'archive_year'];

/**
 * Keeps the `resources` table's storage-tracking columns in sync with
 * Supabase Storage after an upload / replace / archive / restore.
 *
 * Only ever writes the columns listed in RESOURCE_SYNC_FIELDS — never
 * title/description/category_id/subject_id/uploaded_by — and never
 * alters the table's structure. This is a narrow, additive DML path
 * the Storage Service owns for its own bookkeeping; resource.service.js
 * (the Resource Database's CRUD service) is intentionally untouched by
 * this milestone.
 *
 * Calling this directly is supported for callers who manage their own
 * sync timing; the upload/replace/archive/restore functions above call
 * it automatically whenever a `resourceId` is supplied.
 *
 * @param {string} resourceId
 * @param {Partial<Record<typeof RESOURCE_SYNC_FIELDS[number], unknown>>} fields
 * @returns {Promise<ServiceResponse>} data: the updated resources row
 */
export async function syncResourceRecord(resourceId, fields = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.syncResourceRecord`, null);
  if (!resourceId) return fail('resourceId is required.');

  const safe = {};
  for (const key of RESOURCE_SYNC_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(fields, key)) safe[key] = fields[key];
  }
  if (!Object.keys(safe).length) return fail('No valid storage fields provided to sync.');

  safe.updated_at = new Date().toISOString();

  logger.info(`[${SERVICE}.syncResourceRecord] Syncing resources.id=${resourceId} →`, Object.keys(safe).join(', '));

  return serviceCall(
    () => client.from('resources').update(safe).eq('id', resourceId).select().single(),
    `${SERVICE}.syncResourceRecord`
  );
}

/**
 * Shared tail end for upload/replace/archive/restore: optionally syncs
 * the resources row, then folds the sync outcome into the returned
 * ServiceResponse without ever discarding the storage-side success.
 *
 * @param {object} baseData     – the storage-side result payload
 * @param {string|null} resourceId
 * @param {object} syncFields   – passed through to syncResourceRecord()
 * @returns {Promise<ServiceResponse>}
 */
async function _maybeSyncAndReturn(baseData, resourceId, syncFields) {
  if (!resourceId) return ok({ ...baseData, dbSynced: false });

  const syncResult = await syncResourceRecord(resourceId, syncFields);
  if (!syncResult.success) {
    logger.warn(
      `[${SERVICE}] Storage operation succeeded but DB sync failed for resourceId=${resourceId}: ${syncResult.error}`
    );
    return ok({ ...baseData, dbSynced: false, syncError: syncResult.error });
  }
  return ok({ ...baseData, dbSynced: true });
}

// ═══════════════════════════════════════════════════════════════════
// LEGACY / UNRELATED — unchanged from the Authentication milestone
// ═══════════════════════════════════════════════════════════════════

/** Generate a UUID-based file name while preserving the extension. */
function uniqueFileName(originalName) {
  const ext = originalName.split('.').pop()?.toLowerCase() ?? 'bin';
  const uuid = crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  return `${uuid}.${ext}`;
}

/**
 * Validate a File object against a list of allowed MIME types and
 * the global max-upload size. Used only by uploadImage() below — the
 * academic-resources path uses services/core/fileValidation.js instead.
 *
 * @param {File} file
 * @param {string[]} allowedMimeTypes
 * @returns {{ valid: boolean, error: string|null }}
 */
function validateFile(file, allowedMimeTypes) {
  if (!(file instanceof File)) {
    return { valid: false, error: 'The provided value is not a File object.' };
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    return { valid: false, error: `File is too large (${mb} MB). Maximum allowed is 25 MB.` };
  }
  if (!allowedMimeTypes.includes(file.type)) {
    return {
      valid: false,
      error: `File type "${file.type}" is not allowed. Accepted: ${allowedMimeTypes.join(', ')}.`,
    };
  }
  return { valid: true, error: null };
}

/**
 * Upload an image (book cover, thumbnail, or resource preview) to the
 * images bucket. Unrelated to the academic-resources architecture
 * above — kept as-is from the Authentication milestone.
 *
 * @param {File}   file
 * @param {object} pathOptions
 * @param {'books'|'thumbnails'|'misc'} pathOptions.category
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl } on success
 */
export async function uploadImage(file, { category = 'misc' } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadImage`, null);

  const { valid, error } = validateFile(file, ALLOWED_MIME_TYPES.image);
  if (!valid) return fail(error);

  const fileName = uniqueFileName(file.name);
  const path = `${category}/${fileName}`;

  logger.info(`[${SERVICE}.uploadImage] Uploading → ${STORAGE_BUCKETS.IMAGES}/${path}`);

  const result = await serviceCall(
    () => client.storage.from(STORAGE_BUCKETS.IMAGES).upload(path, file, {
      cacheControl: '3600',
      upsert: false,
    }),
    `${SERVICE}.uploadImage`
  );

  if (!result.success) return result;

  const publicUrl = _resolvePublicUrl(client, STORAGE_BUCKETS.IMAGES, path);
  return ok({ path, publicUrl });
}

/**
 * Delete a file from storage by its bucket path. Generic/bucket-
 * agnostic — works for either the 'resources' or 'images' bucket.
 * deleteResourceFile() above is a resources-bucket-scoped convenience
 * wrapper; this primitive is kept for the 'images' bucket and any
 * other future bucket.
 *
 * @param {string} bucket – e.g. STORAGE_BUCKETS.RESOURCES or STORAGE_BUCKETS.IMAGES
 * @param {string} path
 * @returns {Promise<ServiceResponse>}
 */
export async function deleteFile(bucket, path) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.deleteFile`, null);

  logger.info(`[${SERVICE}.deleteFile] Deleting → ${bucket}/${path}`);

  return serviceCall(
    () => client.storage.from(bucket).remove([path]),
    `${SERVICE}.deleteFile`
  );
}

/**
 * Resolve the public CDN URL for a file in a public bucket.
 * No network call — pure URL construction. Generic/bucket-agnostic.
 *
 * @param {string} bucket
 * @param {string} path
 * @returns {Promise<string>}
 */
export async function getPublicUrl(bucket, path) {
  const client = await getSupabaseClient();
  if (!client) {
    logger.warn(`[${SERVICE}.getPublicUrl] Supabase not configured.`);
    return '';
  }
  return _resolvePublicUrl(client, bucket, path);
}

/**
 * Create a time-limited signed URL for a private bucket file.
 * Use this for files that should not be publicly accessible — e.g. if
 * the academic resources bucket is ever switched from public to
 * private (see database/migrations/006_storage_architecture.sql for
 * the commented-out private-bucket variant).
 *
 * @param {string} bucket
 * @param {string} path
 * @param {number} [expiresInSeconds=3600]
 * @returns {Promise<ServiceResponse>} data: { signedUrl }
 */
export async function getSignedUrl(bucket, path, expiresInSeconds = 3600) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.getSignedUrl`, null);

  const result = await serviceCall(
    () => client.storage.from(bucket).createSignedUrl(path, expiresInSeconds),
    `${SERVICE}.getSignedUrl`
  );

  if (!result.success) return result;
  return ok({ signedUrl: result.data?.signedUrl ?? null });
}

// ─── Internal helper ──────────────────────────────────────────────

function _resolvePublicUrl(client, bucket, path) {
  const { data } = client.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl ?? '';
}

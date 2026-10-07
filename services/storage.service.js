/**
 * services/storage.service.js
 * ─────────────────────────────────────────────────────────────────
 * Storage Service — manages all file operations via Supabase Storage.
 *
 * Milestone 3.4B — Storage Architecture for Academic Resources.
 * The current implementation supports both the historical
 * Academic Year → Semester → Subject → Current/Archive object paths and
 * the folder-aware upload path introduced by Migration 026. The logical
 * Vault hierarchy now lives in `resource_folders`; Storage paths are stable
 * object locations rather than a mirror of UI navigation.
 *
 * See also:
 *   • services/STORAGE_ARCHITECTURE.md   – full design write-up
 *   • database/migrations/006_storage_architecture.sql – bucket + RLS
 *   • config/storage.config.js           – bucket name and allow-lists
 *   • services/core/storagePaths.js      – pure path builder/parser
 *   • services/core/fileValidation.js    – centralised file validation
 *
 * Design decisions
 * ────────────────
 *   • Every academic resource file lives in ONE dedicated bucket
 *     (config/storage.config.js#ACADEMIC_RESOURCES_BUCKET, currently
 *     'resources' — the same name already reserved in
 *     config/supabase.config.js#STORAGE_BUCKETS.RESOURCES).
 *   • Paths are human-readable and deterministic. Legacy files use
 *       <year>/<semester>/<subject>/<current|archive>/<file>
 *     while new uploads use the folder-aware category/year/semester/folder
 *     path documented in services/STORAGE_ARCHITECTURE.md.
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
 *     resolveSubjectContext   – legacy Year/Semester/Subject lookup
 *     resolveFolderContext    – current Vault folder context lookup
 *     buildResourceStoragePath / previewResourceFolder – legacy path helpers
 *     uploadResourceFile      – upload a new resource using folder context
 *     replaceResourceFile     – overwrite an existing file's content in place
 *     moveResourceFile        – low-level move within the bucket
 *     archiveResourceFile     – move current → archive (+ DB sync)
 *     restoreResourceFile     – move archive → current (+ DB sync)
 *     deleteResourceFile      – remove a file from storage
 *     resourceFileExists      – existence check
 *     getResourceFileMetadata – size / mime / timestamps
 *     listResourceFiles       – list a folder's contents
 *     syncResourceRecord      – low-level resources-table sync primitive
 *     getResourceFileUrl      – resolve a resource's display/download URL
 *                               (a signed URL — the bucket is private as
 *                               of database/migrations/
 *                               019_academic_resources_members_only.sql)
 *
 *   Legacy / unrelated (unchanged from the Authentication milestone):
 *     uploadImage   – book covers / thumbnails, the separate 'images' bucket
 *     deleteFile    – generic bucket+path delete (works for either bucket)
 *     getPublicUrl  – generic bucket+path public URL resolver
 *     getSignedUrl  – generic bucket+path signed URL resolver
 *
 *   Gallery media (Sprint 3 Phase 3B — Media Uploads + External Links):
 *     uploadGalleryMedia – upload a new image/video into the 'gallery'
 *                          bucket at <memoryId>/<unique-file-name>;
 *                          gallery.service.js#addGalleryImage()/
 *                          addGalleryVideo() are its only callers and
 *                          own the DB insert + rollback-on-failure
 *                          that follows. Deletion (Sprint 3 Phase 3C —
 *                          gallery.service.js#deleteGalleryMedia()/
 *                          clearMemoryMedia()/deleteMemory(), via that
 *                          file's own private _deleteOneMediaItem())
 *                          and this upload's own rollback both reuse
 *                          deleteFile() above rather than a new
 *                          wrapper.
 *
 *   Branding assets (Admin Settings — Backend Integration phase):
 *     uploadBrandingAsset – upload a new Department Logo/Banner into
 *                          the 'branding' bucket at <kind>/<unique-
 *                          file-name>; settings.service.js#updateSettings()
 *                          is its only caller and owns the app_settings
 *                          row update + rollback-on-failure, same split
 *                          as uploadGalleryMedia() above. Deletion of a
 *                          replaced/removed asset reuses deleteFile()
 *                          below rather than a new wrapper.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSupabaseClient } from './core/supabaseClient.js';
import { ok, fail, notConfigured, serviceCall } from './core/apiClient.js';
import {
  STORAGE_BUCKETS,
  ALLOWED_MIME_TYPES,
  MAX_IMAGE_UPLOAD_BYTES,
} from '../config/supabase.config.js';
import {
  ACADEMIC_RESOURCES_BUCKET,
  RESOURCE_STATUS_SEGMENTS,
  GALLERY_BUCKET,
  ALLOWED_GALLERY_IMAGE_EXTENSIONS,
  ALLOWED_GALLERY_VIDEO_EXTENSIONS,
  MAX_GALLERY_FILE_BYTES,
  BRANDING_BUCKET,
  ALLOWED_BRANDING_EXTENSIONS,
  MAX_BRANDING_FILE_BYTES,
  STUDENT_AVATARS_BUCKET,
  ALLOWED_STUDENT_AVATAR_EXTENSIONS,
  MAX_STUDENT_AVATAR_FILE_BYTES,
  TEACHER_PHOTOS_BUCKET,
  ALLOWED_TEACHER_PHOTO_EXTENSIONS,
  MAX_TEACHER_PHOTO_FILE_BYTES,
  ALUMNI_PHOTOS_BUCKET,
  ALLOWED_ALUMNI_PHOTO_EXTENSIONS,
  MAX_ALUMNI_PHOTO_FILE_BYTES,
} from '../config/storage.config.js';
import { validateResourceFile, VALIDATION_ERROR_CODES } from './core/fileValidation.js';
import {
  buildResourceFolder,
  buildResourcePath,
  buildFolderResourcePath,
  buildLooseResourcePath,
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
export { GALLERY_BUCKET };
export { BRANDING_BUCKET };
export { STUDENT_AVATARS_BUCKET };
export { TEACHER_PHOTOS_BUCKET, ALUMNI_PHOTOS_BUCKET };

// ═══════════════════════════════════════════════════════════════════
// ACADEMIC RESOURCE FILES — logical folders + legacy/new physical paths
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
 * Upload a NEW academic resource file using the Migration 026 folder-first
 * context. New uploads use the folder-aware category/year/semester/folder
 * path selected by `resolveFolderContext()`; legacy subject-based paths remain
 * supported for older callers.
 *
 * Normally `folderId` is provided. For backward compatibility, older
 * callers may still provide `subjectId` or a pre-resolved legacy `context`.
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
 *   publicUrl here is pure string construction (_resolvePublicUrl), not
 *   a network call, so it's cheap to include — but as of
 *   database/migrations/019_academic_resources_members_only.sql the
 *   'resources' bucket is private, so this exact string will 404 for
 *   anyone who fetches it. Confirmed unused by every current caller
 *   (AdminResourcesPage.js#handleUploadSubmit() only reads .path/
 *   .fileName/.fileType/.fileSize from this result) — left as
 *   informational-only rather than switched to a signed URL, which
 *   would add a real Storage round-trip to every upload for a value
 *   nothing reads. Use getResourceFileUrl(path) below to actually
 *   display/download a resource after the fact.
 *
 * @example
 * const res = await uploadResourceFile(file, { subjectId: 'uuid', isArchive: false });
 * if (res.success) console.log(res.data.path, res.data.publicUrl);
 */
export async function resolveFolderContext(folderId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.resolveFolderContext`, null);
  if (!folderId) return fail('folderId is required.');

  const result = await serviceCall(
    () => client
      .from('resource_folders')
      .select(`
        id, name, category_id, academic_year_id, semester_id, parent_folder_id, is_system_folder, system_key,
        categories ( id, slug, name ),
        academic_years ( id, year_number, label ),
        semesters ( id, semester_number, semester_type, label )
      `)
      .eq('id', folderId)
      .single(),
    `${SERVICE}.resolveFolderContext`
  );
  if (!result.success) return result;

  const row = result.data;
  if (row.is_system_folder) return fail('A system Lab section cannot receive resources directly.', 'invalid_folder');
  if (!row.categories || !row.academic_years || !row.semesters) return fail('Folder is missing its academic/category context.', 'broken_folder');

  return ok({
    folder: { id: row.id, name: row.name, parentFolderId: row.parent_folder_id },
    category: { id: row.category_id, slug: row.categories.slug, name: row.categories.name },
    academicYear: { id: row.academic_year_id, yearNumber: row.academic_years.year_number, label: row.academic_years.label },
    semester: { id: row.semester_id, semesterNumber: row.semesters.semester_number, semesterType: row.semesters.semester_type, label: row.semesters.label },
  });
}

export async function uploadResourceFile(file, { folderId = null, subjectId = null, context = null, academicYear = null, semester = null, category = null, isArchive = false, resourceId = null } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadResourceFile`, null);

  const validation = validateResourceFile(file);
  if (!validation.valid) return fail(validation.error, validation.code);

  let resolvedContext = context;
  if (!resolvedContext && folderId) {
    const folderResult = await resolveFolderContext(folderId);
    if (!folderResult.success) return folderResult;
    resolvedContext = folderResult.data;
  }
  if (!resolvedContext && subjectId) {
    const ctxResult = await resolveSubjectContext(subjectId);
    if (!ctxResult.success) return ctxResult;
    resolvedContext = ctxResult.data;
  }
  if (!resolvedContext && academicYear && semester && category) {
    resolvedContext = { category, academicYear, semester };
  }
  if (!resolvedContext) return fail('Provide a folder, subject, or explicit category/year/semester context.');

  const uniqueFileName = buildUniqueFileName(file.name);
  let path;
  try {
    path = resolvedContext.folder
      ? buildFolderResourcePath({ ...resolvedContext, categorySlug: resolvedContext.category.slug, isArchive }, uniqueFileName)
      : (resolvedContext.category?.slug
        ? buildLooseResourcePath({ ...resolvedContext, categorySlug: resolvedContext.category.slug, isArchive }, uniqueFileName)
        : buildResourcePath({ ...resolvedContext, isArchive }, uniqueFileName));
  } catch (error) {
    logger.error(`[${SERVICE}.uploadResourceFile] Could not build Storage path:`, error);
    return fail(`Could not prepare the Storage path: ${error?.message || 'invalid upload context.'}`, 'storage_path_error');
  }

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
 *
 *   Same publicUrl caveat as uploadResourceFile() above — pure string
 *   construction, unused by any current caller, and no longer a live
 *   URL now that the 'resources' bucket is private (019). See
 *   getResourceFileUrl(path) below for the real, working equivalent.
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
 * the legacy image-upload max size. Used only by uploadImage() below —
 * the academic-resources path uses services/core/fileValidation.js instead.
 *
 * @param {File} file
 * @param {string[]} allowedMimeTypes
 * @returns {{ valid: boolean, error: string|null }}
 */
function validateFile(file, allowedMimeTypes) {
  if (!(file instanceof File)) {
    return { valid: false, error: 'The provided value is not a File object.' };
  }
  if (file.size > MAX_IMAGE_UPLOAD_BYTES) {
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
 * Use this for files that should not be publicly accessible — e.g. the
 * academic resources bucket, private as of database/migrations/
 * 019_academic_resources_members_only.sql (see that migration for the
 * private-bucket variant this switched to; 006_storage_architecture.sql
 * carries the original, now-superseded sketch of the same idea).
 *
 * createSignedUrl() is itself subject to storage.objects' own SELECT
 * RLS policy for the target bucket/path — Supabase requires `select`
 * permission on the object to mint a signed URL for it at all — so
 * calling this for a resource file correctly fails for a caller who
 * isn't an Admin/Super Admin or a claimed student, the same as any
 * other read of that file would.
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

/**
 * Resolve the URL used to view/download an academic resource file —
 * the resource-specific specialization of getSignedUrl() above, baked
 * to the 'resources' bucket, and unwrapped from a ServiceResponse down
 * to a plain string (or null) so every call site that used to do
 * `resource.publicUrl = await getPublicUrl(ACADEMIC_RESOURCES_BUCKET,
 * resource.storage_path)` can swap to this with a one-line change —
 * see pages/vault/VaultPage.js, pages/search/SearchPage.js,
 * pages/admin/AdminResourcesPage.js, pages/admin/AdminArchivePage.js,
 * and index.html's own homepage resource preview.
 *
 * Returns null (rather than throwing or returning a dead link) when
 * the caller isn't authorized to read the file — storage.objects'
 * resources_bucket_select_members policy (019) makes createSignedUrl()
 * itself fail for anyone who isn't an Admin/Super Admin or a claimed
 * student, so this never hands back a URL that would 403 on click.
 *
 * FEATURE 2 (Optional External URL): a URL-only resource has no
 * storage_path at all, so every one of this function's callers (both
 * pages/vault/VaultPage.js's withPublicUrl() and
 * pages/search/SearchPage.js call it unconditionally with
 * resource.storage_path) needs a plain `null` back rather than a
 * failed signing round-trip against an empty path — resolved here,
 * once, rather than teaching every call site the same guard.
 *
 * @param {string|null|undefined} path - resource.storage_path
 * @param {number} [expiresInSeconds=3600]
 * @returns {Promise<string|null>}
 */
export async function getResourceFileUrl(path, expiresInSeconds = 3600) {
  if (!path) return null;
  const result = await getSignedUrl(ACADEMIC_RESOURCES_BUCKET, path, expiresInSeconds);
  return result.success ? result.data.signedUrl : null;
}

// ═══════════════════════════════════════════════════════════════════
// GALLERY MEDIA — Sprint 3 Phase 3B (Media Uploads + External Links)
// ═══════════════════════════════════════════════════════════════════
//
// One flat bucket-relative path per file — <memoryId>/<unique-file-
// name> — since, unlike the academic-resources hierarchy above,
// gallery_memories has no Year/Semester/Subject chain to fold into
// the path (config/storage.config.js's own Gallery section explains
// why GALLERY_BUCKET/ALLOWED_GALLERY_*_EXTENSIONS/MAX_GALLERY_FILE_
// BYTES live there rather than here — same "constant vs. bucket name"
// split ACADEMIC_RESOURCES_BUCKET already uses above).
//
// Deliberately ONE function, not this section mirroring
// uploadResourceFile's whole replace/move/archive/restore/delete/
// exists/metadata/list family — Phase 3B only ever creates new
// objects; gallery.service.js#addGalleryImage()/addGalleryVideo() are
// its only two callers. Rollback (upload succeeds, the gallery_media
// INSERT fails) and Phase 3C's media deletion
// (gallery.service.js#deleteGalleryMedia()/clearMemoryMedia()/
// deleteMemory()) both reuse the generic deleteFile() below instead of
// a new bucket-scoped deleteGalleryMedia() wrapper here —
// storage.service.js#deleteFile() already IS that wrapper, generic
// across buckets on purpose (see its own doc comment). One difference
// any Phase 3C caller should know about, though: deleteResourceFile()
// above adds its own "was anything actually removed?" check on top of
// Supabase Storage's own remove() (which doesn't error on a path
// that's already missing — see that function's own doc comment), so a
// missing "resources" file reports back as a clear not_found failure.
// deleteFile() here is the older, plainer primitive and has no such
// check, so it reports success even for an object that was never
// there. Harmless for gallery.service.js's own callers — even
// convenient for a delete retry, since re-removing an already-gone
// object becomes a natural no-op instead of a failure — so this stays
// as-is rather than adding that same check here for just one caller.

/**
 * Upload one NEW Gallery image or video into the `gallery` bucket.
 * Storage-only: inserting the matching gallery_media row (and rolling
 * this upload back if that insert fails) is
 * gallery.service.js#addGalleryImage()/addGalleryVideo()'s job — the
 * same "storage.service uploads, the table-owning service inserts +
 * owns rollback" split uploadResourceFile() above and its own caller
 * already use, just with both steps living inside one
 * gallery.service.js function instead of a page controller (see that
 * file's header for why).
 *
 * @param {File} file
 * @param {object} options
 * @param {string} options.memoryId
 * @param {'image'|'video'} options.mediaType
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize }
 */
export async function uploadGalleryMedia(file, { memoryId, mediaType } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadGalleryMedia`, null);
  if (!memoryId) return fail('memoryId is required.');
  if (mediaType !== 'image' && mediaType !== 'video') {
    return fail('mediaType must be "image" or "video".');
  }

  const allowedExtensions = mediaType === 'image' ? ALLOWED_GALLERY_IMAGE_EXTENSIONS : ALLOWED_GALLERY_VIDEO_EXTENSIONS;
  const validation = validateResourceFile(file, { maxBytes: MAX_GALLERY_FILE_BYTES, allowedExtensions });
  if (!validation.valid) return fail(validation.error, validation.code);

  const uniqueFileName = buildUniqueFileName(file.name);
  const path = `${memoryId}/${uniqueFileName}`;

  logger.info(`[${SERVICE}.uploadGalleryMedia] Uploading ${mediaType} → ${GALLERY_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(GALLERY_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadGalleryMedia`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, GALLERY_BUCKET, path);
  return ok({ path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size });
}

/**
 * Upload one NEW Department Logo or Banner into the `branding` bucket.
 * Storage-only: updating the app_settings row's logo_path/banner_path
 * (and deleting the previous asset once that update succeeds, or
 * cleaning this upload back up if it doesn't) is
 * settings.service.js#updateSettings()'s job — the same "storage.
 * service uploads, the table-owning service writes + owns rollback"
 * split uploadGalleryMedia() above and its caller already use.
 *
 * @param {File} file
 * @param {object} options
 * @param {'logo'|'banner'} options.kind
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize }
 */
export async function uploadBrandingAsset(file, { kind } = {}) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadBrandingAsset`, null);
  if (kind !== 'logo' && kind !== 'banner') return fail('kind must be "logo" or "banner".');

  const validation = validateResourceFile(file, { maxBytes: MAX_BRANDING_FILE_BYTES, allowedExtensions: ALLOWED_BRANDING_EXTENSIONS });
  if (!validation.valid) return fail(validation.error, validation.code);

  const uniqueFileName = buildUniqueFileName(file.name);
  const path = `${kind}/${uniqueFileName}`;

  logger.info(`[${SERVICE}.uploadBrandingAsset] Uploading ${kind} → ${BRANDING_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(BRANDING_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadBrandingAsset`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, BRANDING_BUCKET, path);
  return ok({ path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size });
}

// ═══════════════════════════════════════════════════════════════════
// STUDENT AVATARS + TEACHER PHOTOS — FINAL PRE-LAUNCH FIX
// (database/migrations/018_student_and_teacher_photo_uploads.sql)
// ═══════════════════════════════════════════════════════════════════
//
// Three single-purpose upload functions, same "storage.service
// uploads, the table-owning service writes the row + owns rollback"
// split uploadGalleryMedia()/uploadBrandingAsset() above and their own
// callers already use — nothing new introduced here, just two more
// buckets (a third function, uploadStudentAvatarAdmin() — FINAL ADMIN
// MICRO-FIX — shares uploadStudentAvatar()'s own bucket, just a
// different RLS policy/path prefix). See students.service.js#
// updateMyStudentAvatar() and teachers.service.js#createTeacher()/
// updateTeacher() for the two self-service/admin "table-owning
// service" halves (pages/admin/AdminStudentsPage.js is
// uploadStudentAvatarAdmin()'s own), and 018's own header for why each
// bucket's path scheme is shaped the way it is below.

/**
 * Upload a NEW student profile photo into the `student-avatars`
 * bucket, inside the signed-in caller's own `${user.id}/` folder —
 * required by student_avatars_bucket_insert_own (018), which only
 * lets a caller write inside a folder named after their own
 * auth.uid(). Storage-only: writing the resulting path onto the
 * caller's claimed students row (and cleaning up whatever this
 * replaces) is students.service.js#updateMyStudentAvatar()'s job —
 * this function never touches the `students` table.
 *
 * @param {File} file
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize }
 */
export async function uploadStudentAvatar(file) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadStudentAvatar`, null);

  const { data: { user } = {} } = await client.auth.getUser();
  if (!user) return fail('You need to sign in to upload a profile picture.');

  const validation = validateResourceFile(file, { maxBytes: MAX_STUDENT_AVATAR_FILE_BYTES, allowedExtensions: ALLOWED_STUDENT_AVATAR_EXTENSIONS });
  if (!validation.valid) return fail(validation.error, validation.code);

  const uniqueFileName = buildUniqueFileName(file.name);
  const path = `${user.id}/${uniqueFileName}`;

  logger.info(`[${SERVICE}.uploadStudentAvatar] Uploading → ${STUDENT_AVATARS_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(STUDENT_AVATARS_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadStudentAvatar`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, STUDENT_AVATARS_BUCKET, path);
  return ok({ path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size });
}

/**
 * Upload a NEW student profile photo on the ADMIN's behalf — FINAL
 * ADMIN MICRO-FIX — into the same `student-avatars` bucket
 * uploadStudentAvatar() above uses, via the separate
 * student_avatars_bucket_insert_admin policy (018), which — unlike
 * student_avatars_bucket_insert_own — has no per-caller folder
 * restriction, just `is_admin()`.
 *
 * Nested under `admin/<studentId>/…` rather than that self-service
 * function's own `<uid>/…`: deliberately outside any real user's own
 * uid folder (a UUID never equals the literal string "admin"), so an
 * admin upload can never collide with, or be mistaken for, that
 * student's own self-service folder — replacement/deletion stays
 * unambiguous whichever side last touched the row. See
 * pages/admin/AdminStudentsPage.js for why `studentId` always already
 * refers to a real, already-created row by the time this is called
 * (a brand-new student is created first specifically so this has an
 * id to nest under) — unlike uploadTeacherPhoto() below, which has no
 * id to nest under even for an edit, and so stays flat.
 *
 * Storage-only: writing the resulting path onto the student row (and
 * cleaning up whatever this replaces or removes) is
 * pages/admin/AdminStudentsPage.js's job — same page-owns-rollback
 * split uploadTeacherPhoto()'s own AdminTeachersPage.js caller uses.
 *
 * @param {File} file
 * @param {string} studentId - the student row this photo belongs to; must already exist (see above)
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize }
 */
export async function uploadStudentAvatarAdmin(file, studentId) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadStudentAvatarAdmin`, null);

  if (!studentId) return fail('studentId is required.');

  const validation = validateResourceFile(file, { maxBytes: MAX_STUDENT_AVATAR_FILE_BYTES, allowedExtensions: ALLOWED_STUDENT_AVATAR_EXTENSIONS });
  if (!validation.valid) return fail(validation.error, validation.code);

  const uniqueFileName = buildUniqueFileName(file.name);
  const path = `admin/${studentId}/${uniqueFileName}`;

  logger.info(`[${SERVICE}.uploadStudentAvatarAdmin] Uploading → ${STUDENT_AVATARS_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(STUDENT_AVATARS_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadStudentAvatarAdmin`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, STUDENT_AVATARS_BUCKET, path);
  return ok({ path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size });
}

/**
 * Upload a NEW teacher photo into the `teacher-photos` bucket — Admin
 * only (RLS: teacher_photos_bucket_insert_admin, 018). One flat
 * bucket-relative `<unique-file-name>`, unlike uploadBrandingAsset()'s
 * `<kind>/<unique-file-name>` above: this bucket holds only one kind
 * of asset, and — unlike uploadGalleryMedia()'s `<memoryId>/…` — a
 * brand-new teacher (Admin → Teachers → "+ Add Teacher") has no id
 * yet at the moment a photo is picked, so there is no entity id to
 * nest under even if a second kind existed. Storage-only: writing the
 * resulting path onto the teacher row (and cleaning up whatever this
 * replaces or removes) is pages/admin/AdminTeachersPage.js's job — the
 * same page-owns-rollback split pages/admin/AdminResourcesPage.js/
 * AdminSettingsPage.js already use for their own uploads.
 *
 * @param {File} file
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize }
 */
export async function uploadTeacherPhoto(file) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadTeacherPhoto`, null);

  const validation = validateResourceFile(file, { maxBytes: MAX_TEACHER_PHOTO_FILE_BYTES, allowedExtensions: ALLOWED_TEACHER_PHOTO_EXTENSIONS });
  if (!validation.valid) return fail(validation.error, validation.code);

  const path = buildUniqueFileName(file.name);

  logger.info(`[${SERVICE}.uploadTeacherPhoto] Uploading → ${TEACHER_PHOTOS_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(TEACHER_PHOTOS_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadTeacherPhoto`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, TEACHER_PHOTOS_BUCKET, path);
  return ok({ path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size });
}

/**
 * Upload a NEW alumni photo into the `alumni-photos` bucket — Admin only
 * (RLS: alumni_photos_bucket_insert_admin, migration 024). Same shape as
 * uploadTeacherPhoto() above and for the same reason: one flat
 * bucket-relative `<unique-file-name>`, because a brand-new alumni record
 * has no id yet when its photo is picked. Storage-only — writing the path
 * onto the alumni row (and cleaning up whatever it replaces/removes) is
 * pages/admin/AdminAlumniPage.js's job.
 *
 * @param {File} file
 * @returns {Promise<ServiceResponse>}
 *   data: { path, publicUrl, fileName, fileType, fileSize }
 */
export async function uploadAlumniPhoto(file) {
  const client = await getSupabaseClient();
  if (!client) return notConfigured(`${SERVICE}.uploadAlumniPhoto`, null);

  const validation = validateResourceFile(file, { maxBytes: MAX_ALUMNI_PHOTO_FILE_BYTES, allowedExtensions: ALLOWED_ALUMNI_PHOTO_EXTENSIONS });
  if (!validation.valid) return fail(validation.error, validation.code);

  const path = buildUniqueFileName(file.name);

  logger.info(`[${SERVICE}.uploadAlumniPhoto] Uploading → ${ALUMNI_PHOTOS_BUCKET}/${path}`);

  const uploadResult = await serviceCall(
    () => client.storage.from(ALUMNI_PHOTOS_BUCKET).upload(path, file, {
      cacheControl: '3600',
      upsert: false, // a brand-new upload must never silently overwrite
      contentType: file.type || undefined,
    }),
    `${SERVICE}.uploadAlumniPhoto`
  );
  if (!uploadResult.success) return uploadResult;

  const publicUrl = _resolvePublicUrl(client, ALUMNI_PHOTOS_BUCKET, path);
  return ok({ path, publicUrl, fileName: file.name, fileType: validation.extension, fileSize: file.size });
}

// ─── Internal helper ──────────────────────────────────────────────

function _resolvePublicUrl(client, bucket, path) {
  const { data } = client.storage.from(bucket).getPublicUrl(path);
  return data?.publicUrl ?? '';
}

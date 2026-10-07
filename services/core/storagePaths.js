/**
 * services/core/storagePaths.js
 * ─────────────────────────────────────────────────────────────────
 * Pure, framework-free helpers for building and parsing academic-resource
 * Storage paths. The new Vault architecture (migration 026) makes the
 * logical `resource_folders` tree authoritative for navigation while keeping
 * physical Storage paths independent from folder renames/moves.
 *
 * LEGACY PATH SCHEME
 *   <year>/<semester>/<subject>/<status>/<unique-file-name>
 *
 * NEW UPLOAD PATH SCHEME
 *   category-<category>/<year>/<semester>/<folder>/<status>/<file>
 *
 * Existing objects remain on their historical subject-based paths. New
 * uploads use the folder-aware builder. Archive batches are logical database
 * snapshots and do not require copying or physically moving Storage objects.
 *
 * No Supabase calls live here; services/storage.service.js resolves database
 * context and calls these pure builders.
 * ─────────────────────────────────────────────────────────────────
 */

import { RESOURCE_STATUS_SEGMENTS } from '../../config/storage.config.js';

const SLUG_UNSAFE = /[^a-z0-9]+/g;
const TRIM_HYPHENS = /^-+|-+$/g;

export function slugify(text = '') {
  const slug = String(text)
    .toLowerCase()
    .trim()
    .replace(SLUG_UNSAFE, '-')
    .replace(TRIM_HYPHENS, '')
    .slice(0, 60);
  return slug || 'untitled';
}

// ─── Segment builders ─────────────────────────────────────────────

/**
 * @param {number} yearNumber  – 1-4 (config/academic.config.js#TOTAL_YEARS)
 * @returns {string} e.g. "year-1"
 */
export function academicYearSegment(yearNumber) {
  if (!Number.isFinite(yearNumber)) {
    throw new Error('academicYearSegment: yearNumber must be a finite number.');
  }
  return `year-${yearNumber}`;
}

/**
 * @param {{semesterNumber: number, semesterType?: string}} semester
 * @returns {string} e.g. "semester-1-odd"
 */
export function semesterSegment({ semesterNumber, semesterType } = {}) {
  if (!Number.isFinite(semesterNumber)) {
    throw new Error('semesterSegment: semesterNumber must be a finite number.');
  }
  const typeSuffix = semesterType ? `-${slugify(semesterType)}` : '';
  return `semester-${semesterNumber}${typeSuffix}`;
}

/**
 * Stable, collision-resistant legacy subject segment: slugified name +
 * first 8 hex characters of the subject's UUID. Kept for existing Storage paths.
 *
 * @param {{id: string, name?: string}} subject
 * @returns {string} e.g. "fluid-mechanics-3f9a2b1c"
 */
export function subjectSegment({ id, name } = {}) {
  if (!id) throw new Error('subjectSegment: subject id is required.');
  const shortId = String(id).replace(/-/g, '').slice(0, 8);
  return `${slugify(name)}-${shortId}`;
}

/**
 * @param {boolean} isArchive
 * @returns {'current'|'archive'}
 */
export function statusSegment(isArchive) {
  return isArchive ? RESOURCE_STATUS_SEGMENTS.ARCHIVE : RESOURCE_STATUS_SEGMENTS.CURRENT;
}

// ─── Folder / path builders ───────────────────────────────────────

/**
 * @typedef {Object} ResourcePathContext
 * @property {{yearNumber: number}} academicYear
 * @property {{semesterNumber: number, semesterType?: string}} semester
 * @property {{id: string, name?: string}} subject
 * @property {boolean} [isArchive=false]
 */

/**
 * Builds the folder (no file name) for a resource.
 * @param {ResourcePathContext} context
 * @returns {string}
 */
export function buildResourceFolder({ academicYear, semester, subject, isArchive = false } = {}) {
  return [
    academicYearSegment(academicYear?.yearNumber),
    semesterSegment(semester || {}),
    subjectSegment(subject || {}),
    statusSegment(isArchive),
  ].join('/');
}

/**
 * Builds the full storage path: folder + file name.
 * @param {ResourcePathContext} context
 * @param {string} fileName  – typically from buildUniqueFileName()
 * @returns {string}
 */
export function buildResourcePath(context, fileName) {
  if (!fileName) throw new Error('buildResourcePath: fileName is required.');
  return `${buildResourceFolder(context)}/${fileName}`;
}



/**
 * Stable folder segment for the folder-driven Vault path scheme.
 * @param {{id: string, name?: string}} folder
 * @returns {string}
 */
export function folderSegment({ id, name } = {}) {
  if (!id) throw new Error('folderSegment: folder id is required.');
  const shortId = String(id).replace(/-/g, '').slice(0, 8);
  return `${slugify(name)}-${shortId}`;
}

/**
 * Builds a new storage folder for the folder-driven Vault architecture.
 * Existing objects keep their historical subject-based paths; this helper
 * is used only for newly uploaded files after migration 026.
 * @param {{categorySlug: string, academicYear: {yearNumber: number}, semester: {semesterNumber: number, semesterType?: string}, folder: {id: string, name?: string}, isArchive?: boolean}} context
 * @returns {string}
 */
export function buildFolderResourceFolder({ categorySlug, academicYear, semester, folder, isArchive = false } = {}) {
  if (!categorySlug) throw new Error('buildFolderResourceFolder: categorySlug is required.');
  return [
    `category-${slugify(categorySlug)}`,
    academicYearSegment(academicYear?.yearNumber),
    semesterSegment(semester || {}),
    folderSegment(folder || {}),
    statusSegment(isArchive),
  ].join('/');
}

export function buildFolderResourcePath(context, fileName) {
  if (!fileName) throw new Error('buildFolderResourcePath: fileName is required.');
  return `${buildFolderResourceFolder(context)}/${fileName}`;
}


/** Builds a storage folder for a resource that is intentionally not inside a custom folder. */
export function buildLooseResourceFolder({ categorySlug, academicYear, semester, isArchive = false } = {}) {
  if (!categorySlug) throw new Error('buildLooseResourceFolder: categorySlug is required.');
  return [
    `category-${slugify(categorySlug)}`,
    academicYearSegment(academicYear?.yearNumber),
    semesterSegment(semester || {}),
    statusSegment(isArchive),
  ].join('/');
}

export function buildLooseResourcePath(context, fileName) {
  if (!fileName) throw new Error('buildLooseResourcePath: fileName is required.');
  return `${buildLooseResourceFolder(context)}/${fileName}`;
}

// ─── Unique file name ─────────────────────────────────────────────

function _shortId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().replace(/-/g, '').slice(0, 10);
  }
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * Sanitises an original file name into a readable-but-safe stem, then
 * appends a short random suffix + the original extension. This keeps
 * file names human-readable (unlike a pure-UUID name) while still
 * guaranteeing uniqueness on every upload.
 *
 * @param {string} originalName  – e.g. "Lecture 1 (Intro).pdf"
 * @returns {string}             – e.g. "lecture-1-intro_7gk2p1ab90.pdf"
 */
export function buildUniqueFileName(originalName = 'file') {
  const name = String(originalName);
  const dot = name.lastIndexOf('.');
  const hasExt = dot > 0 && dot < name.length - 1;
  const stem = hasExt ? name.slice(0, dot) : name;
  const ext = hasExt ? name.slice(dot + 1).toLowerCase() : '';

  const safeStem = slugify(stem).slice(0, 80) || 'file';
  const suffix = _shortId();

  return ext ? `${safeStem}_${suffix}.${ext}` : `${safeStem}_${suffix}`;
}

// ─── Parser ───────────────────────────────────────────────────────

/**
 * @typedef {Object} ParsedResourcePath
 * @property {string} academicYearSegment
 * @property {string} semesterSegment
 * @property {string} subjectSegment
 * @property {'current'|'archive'} status
 * @property {string} fileName
 */

/**
 * Decomposes a legacy subject-based Storage path back into its segments.
 * Kept for low-level compatibility helpers. The active Vault move/archive
 * operations do not need to move the physical object.
 *
 * @param {string} path
 * @returns {ParsedResourcePath|null}  null if the path doesn't match the expected 5-segment shape
 */
export function parseResourcePath(path = '') {
  const parts = String(path).split('/').filter(Boolean);
  if (parts.length < 5) return null;

  const [yearSeg, semesterSeg, subjectSeg, statusSeg, ...rest] = parts;
  if (statusSeg !== RESOURCE_STATUS_SEGMENTS.CURRENT && statusSeg !== RESOURCE_STATUS_SEGMENTS.ARCHIVE) {
    return null;
  }

  return {
    academicYearSegment: yearSeg,
    semesterSegment: semesterSeg,
    subjectSegment: subjectSeg,
    status: statusSeg,
    fileName: rest.join('/'),
  };
}

export default {
  slugify,
  academicYearSegment,
  semesterSegment,
  subjectSegment,
  statusSegment,
  buildResourceFolder,
  buildResourcePath,
  folderSegment,
  buildFolderResourceFolder,
  buildFolderResourcePath,
  buildLooseResourceFolder,
  buildLooseResourcePath,
  buildUniqueFileName,
  parseResourcePath,
};

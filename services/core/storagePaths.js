/**
 * services/core/storagePaths.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.4B — Storage Architecture for Academic Resources.
 *
 * Pure, framework-free helpers for building and parsing storage
 * paths. No Supabase calls live here — services/storage.service.js
 * is the impure layer that resolves a subjectId into the context this
 * module needs, then calls buildResourcePath().
 *
 * PATH SCHEME
 * ───────────
 *   <academic-year-segment>/<semester-segment>/<subject-segment>/<status>/<unique-file-name>
 *
 *   academic-year-segment  "year-1"
 *   semester-segment       "semester-1-odd"   (global semester number + odd/even)
 *   subject-segment        "fluid-mechanics-3f9a2b1c"  (slugified name + short id)
 *   status                 "current" | "archive"
 *
 * DESIGN NOTES
 * ────────────
 * • Human-readable: every segment reads naturally in the Supabase
 *   Storage browser, unlike a flat UUID-only scheme.
 * • Scalable: nesting by year/semester/subject means no folder ever
 *   needs to hold more than one subject's worth of files, regardless
 *   of how many years/subjects the catalogue grows to.
 * • Collision-resistant: the subject segment appends a short slice of
 *   the subject's UUID, so renamed/duplicate-named subjects can never
 *   collide; the file name appends a short random suffix.
 * • Stable: a path is computed once at upload time and then stored
 *   verbatim in resources.storage_path. Renaming a subject later does
 *   not move already-uploaded files — paths are an immutable record
 *   of where a file lives, not a live reflection of current metadata.
 * ─────────────────────────────────────────────────────────────────
 */

import { RESOURCE_STATUS_SEGMENTS } from '../../config/storage.config.js';

const SLUG_UNSAFE = /[^a-z0-9]+/g;
const TRIM_HYPHENS = /^-+|-+$/g;

// ─── Slugify ──────────────────────────────────────────────────────

/**
 * Lowercase, hyphenated, filesystem-safe slug.
 * @param {string} text
 * @returns {string}
 */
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
 * Stable, collision-resistant subject segment: slugified name +
 * first 8 hex characters of the subject's UUID.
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
 * Decomposes a generated storage path back into its segments.
 * Useful for moving a file between "current" and "archive" without
 * needing to re-resolve the subject's full academic context.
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
  buildUniqueFileName,
  parseResourcePath,
};

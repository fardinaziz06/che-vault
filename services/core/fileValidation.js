/**
 * services/core/fileValidation.js
 * ─────────────────────────────────────────────────────────────────
 * Milestone 3.4B — Storage Architecture for Academic Resources.
 *
 * Centralised, reusable file validation. Pure functions only — no
 * Supabase calls, no DOM access beyond reading plain
 * { name, size, type } properties — so this module works with a
 * browser File object today and is just as usable from a future
 * upload form, a Node-based admin script, or a unit test.
 *
 * Validates exactly what Milestone 3.4B asks for:
 *   • File extension     — against ALLOWED_RESOURCE_EXTENSIONS
 *   • Maximum file size   — against MAX_RESOURCE_FILE_BYTES
 *   • Empty files         — size <= 0
 *   • Invalid filenames   — unsafe characters, path traversal, blank,
 *                           too long, or "." / ".."
 *
 * USAGE
 * ─────
 *   import { validateResourceFile } from '../../services/core/fileValidation.js';
 *
 *   const { valid, error, code, extension } = validateResourceFile(file);
 *   if (!valid) return showError(error);
 * ─────────────────────────────────────────────────────────────────
 */

import {
  ALLOWED_RESOURCE_EXTENSIONS,
  MAX_RESOURCE_FILE_BYTES,
  MAX_FILENAME_LENGTH,
} from '../../config/storage.config.js';

// ─── Error codes ──────────────────────────────────────────────────

/** @readonly */
export const VALIDATION_ERROR_CODES = Object.freeze({
  NO_FILE: 'no_file',
  INVALID_FILENAME: 'invalid_filename',
  EMPTY_FILE: 'empty_file',
  FILE_TOO_LARGE: 'file_too_large',
  INVALID_EXTENSION: 'invalid_extension',
});

// ─── Filename safety ──────────────────────────────────────────────

// Characters that are unsafe across common filesystems and/or enable
// path traversal (forward/back slash, NUL, and other control chars).
const UNSAFE_FILENAME_CHARS = /[\\/:*?"<>|\x00-\x1F]/;
const ONLY_DOTS_OR_WHITESPACE = /^[.\s]*$/;

/**
 * Checks a raw file name for safety — independent of extension.
 * Does NOT check the extension allow-list; see isAllowedExtension().
 *
 * @param {string} fileName
 * @returns {boolean}
 */
export function hasValidFilename(fileName) {
  if (typeof fileName !== 'string') return false;

  const trimmed = fileName.trim();

  if (!trimmed) return false;
  if (trimmed.length > MAX_FILENAME_LENGTH) return false;
  if (ONLY_DOTS_OR_WHITESPACE.test(trimmed)) return false;
  if (UNSAFE_FILENAME_CHARS.test(trimmed)) return false;
  if (trimmed !== fileName) return false; // reject leading/trailing whitespace outright

  return true;
}

// ─── Extension ────────────────────────────────────────────────────

/**
 * Extracts the lowercase extension (without the dot) from a file name.
 * Returns '' when there is no extension.
 *
 * @param {string} fileName
 * @returns {string}
 */
export function getFileExtension(fileName = '') {
  const name = String(fileName);
  const dot = name.lastIndexOf('.');
  if (dot <= 0 || dot === name.length - 1) return '';
  return name.slice(dot + 1).toLowerCase();
}

/**
 * @param {string} extension  – without the leading dot
 * @param {string[]} [allowedExtensions]
 * @returns {boolean}
 */
export function isAllowedExtension(extension, allowedExtensions = ALLOWED_RESOURCE_EXTENSIONS) {
  if (!extension) return false;
  return allowedExtensions.map((e) => e.toLowerCase()).includes(extension.toLowerCase());
}

// ─── Size ─────────────────────────────────────────────────────────

/** @param {number} size  @returns {boolean} */
export function isEmptyFile(size) {
  return typeof size !== 'number' || !Number.isFinite(size) || size <= 0;
}

/**
 * @param {number} size
 * @param {number} [maxBytes]
 * @returns {boolean}
 */
export function isWithinSizeLimit(size, maxBytes = MAX_RESOURCE_FILE_BYTES) {
  return typeof size === 'number' && Number.isFinite(size) && size <= maxBytes;
}

// ─── Composite validator ──────────────────────────────────────────

/**
 * @typedef {Object} FileValidationResult
 * @property {boolean} valid
 * @property {string|null} code      – one of VALIDATION_ERROR_CODES, or null when valid
 * @property {string|null} error     – human-readable message, or null when valid
 * @property {string|null} extension – normalised lowercase extension, or null when invalid
 */

/**
 * Runs the full Milestone 3.4B validation pipeline against a
 * File-like object ({ name, size, type? }).
 *
 * Order matters: filename safety is checked first (an unsafe name is
 * the most fundamental problem), then emptiness, then size, then
 * extension — so the first error reported is always the most
 * actionable one for the caller to show a user.
 *
 * @param {{name: string, size: number, type?: string}} file
 * @param {{maxBytes?: number, allowedExtensions?: string[]}} [options]
 * @returns {FileValidationResult}
 */
export function validateResourceFile(file, { maxBytes = MAX_RESOURCE_FILE_BYTES, allowedExtensions = ALLOWED_RESOURCE_EXTENSIONS } = {}) {
  if (!file || typeof file !== 'object' || typeof file.name !== 'string') {
    return { valid: false, code: VALIDATION_ERROR_CODES.NO_FILE, error: 'No file was provided.', extension: null };
  }

  if (!hasValidFilename(file.name)) {
    return {
      valid: false,
      code: VALIDATION_ERROR_CODES.INVALID_FILENAME,
      error: 'The file name is invalid — it is blank, too long, or contains unsafe characters.',
      extension: null,
    };
  }

  if (isEmptyFile(file.size)) {
    return { valid: false, code: VALIDATION_ERROR_CODES.EMPTY_FILE, error: 'The file is empty.', extension: null };
  }

  if (!isWithinSizeLimit(file.size, maxBytes)) {
    const mb = (file.size / 1024 / 1024).toFixed(1);
    const maxMb = (maxBytes / 1024 / 1024).toFixed(0);
    return {
      valid: false,
      code: VALIDATION_ERROR_CODES.FILE_TOO_LARGE,
      error: `File is too large (${mb} MB). Maximum allowed is ${maxMb} MB.`,
      extension: null,
    };
  }

  const extension = getFileExtension(file.name);
  if (!isAllowedExtension(extension, allowedExtensions)) {
    return {
      valid: false,
      code: VALIDATION_ERROR_CODES.INVALID_EXTENSION,
      error: `File type "${extension || 'unknown'}" is not allowed. Accepted: ${allowedExtensions.join(', ').toUpperCase()}.`,
      extension: extension || null,
    };
  }

  return { valid: true, code: null, error: null, extension };
}

export default {
  VALIDATION_ERROR_CODES,
  hasValidFilename,
  getFileExtension,
  isAllowedExtension,
  isEmptyFile,
  isWithinSizeLimit,
  validateResourceFile,
};

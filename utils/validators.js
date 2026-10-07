/**
 * utils/validators.js
 * Generic, content-agnostic validation helpers — e.g. form input
 * checks and upload guards used by future pages such as Vault's
 * upload form or Admin Dashboard's forms.
 */

export const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;

export const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''));

/**
 * A "safe enough" external URL check for the Gallery link dialog
 * (Sprint 3 Phase 3B) — the browser's own URL parser plus an http(s)-
 * only allow-list, not a hand-rolled regex and not a new dependency
 * (this feature's own brief: "Do not invent a complicated URL-
 * validation library if the project doesn't already use one").
 * @param {string} value
 * @returns {boolean}
 */
export function isValidUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** @param {File} file  @param {string[]} allowedExtensions e.g. ['pdf','docx'] */
export function isAllowedFileType(file, allowedExtensions = []) {
  if (!file?.name) return false;
  const ext = file.name.split('.').pop()?.toLowerCase();
  return allowedExtensions.map((e) => e.toLowerCase()).includes(ext);
}

export function isWithinMaxSize(file, maxBytes) {
  return Boolean(file) && typeof file.size === 'number' && file.size <= maxBytes;
}

export function isInRange(value, min, max) {
  return typeof value === 'number' && value >= min && value <= max;
}

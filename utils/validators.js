/**
 * utils/validators.js
 * Generic, content-agnostic validation helpers — e.g. form input
 * checks and upload guards used by future pages such as Vault's
 * upload form or Admin Dashboard's forms.
 */

export const isNonEmptyString = (value) => typeof value === 'string' && value.trim().length > 0;

export const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || ''));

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

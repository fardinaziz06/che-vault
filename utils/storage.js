/**
 * utils/storage.js
 * Namespaced, failure-safe wrapper around localStorage. Generic
 * key/value helper — not tied to any specific feature. Useful later
 * for things like caching the signed-in user's session hint or
 * remembering UI preferences (e.g. last-viewed semester filter).
 */

const NAMESPACE = 'chevault:';

function isStorageAvailable() {
  try {
    const testKey = `${NAMESPACE}__test__`;
    window.localStorage.setItem(testKey, '1');
    window.localStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

export function getItem(key, fallback = null) {
  if (!isStorageAvailable()) return fallback;
  try {
    const raw = window.localStorage.getItem(NAMESPACE + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setItem(key, value) {
  if (!isStorageAvailable()) return false;
  try {
    window.localStorage.setItem(NAMESPACE + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeItem(key) {
  if (!isStorageAvailable()) return false;
  try {
    window.localStorage.removeItem(NAMESPACE + key);
    return true;
  } catch {
    return false;
  }
}

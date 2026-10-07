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

/**
 * ─── Session variants — Milestone 2.3 (SPA Conversion) ───────────────
 * Same namespaced, failure-safe shape as getItem/setItem/removeItem
 * above, backed by sessionStorage instead of localStorage. Added for
 * services/navigationState.service.js's "remember filters/search/scroll
 * for this browser tab, forget them when the tab closes" needs (spec
 * Part 3 "Shared Application State" / Part 7 "Navigation Memory") —
 * localStorage would leak a Vault search query across completely
 * unrelated future sessions (and computers, on a shared machine),
 * which "remember where I was" doesn't actually call for.
 * isStorageAvailable() above is intentionally not reused here even
 * though the check is identical in shape, since it probes
 * window.localStorage specifically — see isSessionStorageAvailable().
 */

function isSessionStorageAvailable() {
  try {
    const testKey = `${NAMESPACE}__test__`;
    window.sessionStorage.setItem(testKey, '1');
    window.sessionStorage.removeItem(testKey);
    return true;
  } catch {
    return false;
  }
}

export function getSessionItem(key, fallback = null) {
  if (!isSessionStorageAvailable()) return fallback;
  try {
    const raw = window.sessionStorage.getItem(NAMESPACE + key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export function setSessionItem(key, value) {
  if (!isSessionStorageAvailable()) return false;
  try {
    window.sessionStorage.setItem(NAMESPACE + key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function removeSessionItem(key) {
  if (!isSessionStorageAvailable()) return false;
  try {
    window.sessionStorage.removeItem(NAMESPACE + key);
    return true;
  } catch {
    return false;
  }
}

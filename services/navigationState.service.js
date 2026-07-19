/**
 * services/navigationState.service.js
 * ─────────────────────────────────────────────────────────────────
 * Shared, session-scoped application state — Milestone 2.3 (Single
 * Page Application Conversion), Part 3 ("Shared Application State")
 * and Part 7 ("Navigation Memory").
 *
 * Backed by utils/storage.js's sessionStorage helpers, not a new
 * in-memory store: a plain module-level variable would be wiped
 * every time the user crosses between the two real HTML documents
 * this app is currently split across (the Vault/Search pair and the
 * Admin Console each have their own — see services/router.service.js's
 * header for the full picture), so anything meant to survive a "leave
 * this section and come back" round trip has to live somewhere that
 * outlives the JS context, not in a variable that dies with it.
 * sessionStorage (not localStorage) on purpose: this is "remember
 * what I was doing this visit", not a permanent preference — it
 * clears when the tab closes, matching the lifetime of the in-memory
 * state it's standing in for.
 *
 * This module deliberately does NOT talk to Supabase, know about any
 * specific page's UI, or replace anything already working —
 * pages/vault/VaultPage.js's and pages/search/SearchPage.js's own
 * local `state` variables (search/category/subject/fileType/sort/
 * semester/year) are unchanged; this only adds an opt-in save/restore
 * around them (see each file's own Milestone 2.3 addendum). "Current
 * user" — the other piece of "Shared Application State" the spec
 * names — already has a home (services/auth.service.js#getCurrentUser()
 * / getSession()) and doesn't need a second copy here; see
 * layouts/AdminLayout.js's Milestone 2.3 addendum for how that value
 * is now cached per document instead of re-fetched on every
 * in-console navigation, which covers "preserve current user" +
 * "avoid re-fetching unnecessarily" together.
 *
 * Usage:
 *   import { saveFilterState, getFilterState } from '../../services/navigationState.service.js';
 *
 *   // on mount, before falling back to a page's own DEFAULT_STATE:
 *   const remembered = getFilterState('vault');
 *
 *   // on every change (toolbar onChange, chip click, reset):
 *   saveFilterState('vault', state);
 * ─────────────────────────────────────────────────────────────────
 */

import { getSessionItem, setSessionItem } from '../utils/storage.js';
import { logger } from '../utils/logger.js';

const FILTER_STATE_PREFIX = 'nav:filters:';
const LAST_ROUTE_KEY = 'nav:last-route';

/**
 * Persists a page's own filter/search/sort/etc. state, keyed by a
 * short, page-owned namespace (e.g. 'vault', 'search') so two
 * different pages' remembered state can never collide. `state` should
 * be a plain, JSON-serializable object — exactly the shape each page
 * already keeps as its own local `state` variable.
 *
 * @param {string} namespace - short, unique per calling page (e.g. 'vault')
 * @param {object} state
 */
export function saveFilterState(namespace, state) {
  if (!namespace || typeof state !== 'object' || state === null) return;
  setSessionItem(FILTER_STATE_PREFIX + namespace, state);
}

/**
 * @param {string} namespace
 * @returns {object|null} the last-saved state for this namespace, or
 *          null if nothing was saved yet this session (or storage is
 *          unavailable — private browsing, quota, etc.). Callers
 *          should always be prepared to fall back to their own
 *          DEFAULT_STATE, exactly as if this returned null.
 */
export function getFilterState(namespace) {
  if (!namespace) return null;
  return getSessionItem(FILTER_STATE_PREFIX + namespace, null);
}

/**
 * Records the most recently *entered* route — Part 3's "Recently
 * opened page". Called by services/router.service.js on every
 * successful client-side navigation (see that file). Real (full page
 * reload) navigations don't call this today; nothing in this
 * milestone consumes the value yet — no "recently visited" UI exists
 * — so wiring every page's own bootstrap script (including
 * index.html's, the one file this milestone is most careful not to
 * touch — see README.md's Milestone 2.3 section) isn't worth it for a
 * value nothing reads back yet. Ready for a future phase to build
 * that UI against, the same way services/permissions.service.js's
 * canAccessRoute() shipped ahead of any page that calls it.
 *
 * @param {{ id: string, path: string, title: string }} route
 */
export function saveLastRoute(route) {
  if (!route?.id) return;
  const ok = setSessionItem(LAST_ROUTE_KEY, {
    id: route.id,
    path: route.path,
    title: route.title,
    at: Date.now(),
  });
  if (!ok) {
    logger.debug('[navigationState.service] sessionStorage unavailable — "last route" not remembered this visit.');
  }
}

/** @returns {{ id: string, path: string, title: string, at: number }|null} */
export function getLastRoute() {
  return getSessionItem(LAST_ROUTE_KEY, null);
}

export default {
  saveFilterState,
  getFilterState,
  saveLastRoute,
  getLastRoute,
};

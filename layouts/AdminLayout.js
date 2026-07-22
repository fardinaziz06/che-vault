/**
 * layouts/AdminLayout.js
 * ─────────────────────────────────────────────────────────────────
 * Reusable Admin Console layout (Phase 3.5.1 — Vault Console Layout).
 * Every admin page (`pages/admin-dashboard/AdminDashboardPage.js`,
 * `pages/admin/*Page.js`) builds its content by calling
 * `createAdminLayout()` once and rendering into the returned
 * `contentEl`. Composes:
 *
 *   - components/dashboard/Sidebar.js  (left navigation)
 *   - components/dashboard/Topbar.js   (logo, user, logout)
 *   - a <main class="admin-content">   (page-specific content slot)
 *
 * Route protection lives here, in one place, so every admin page
 * gets it "for free" instead of repeating the same guard six times:
 *
 *   1. getCurrentUser() — server-validated, since this gates an
 *      admin-only area (see auth.service.js's own guidance to prefer
 *      this over the local-only getSession() for security-sensitive
 *      checks).
 *   2. permissions.service.js#canAccessRoute(user, route) — the
 *      existing Admin/Super-Admin route guard, unchanged. This phase
 *      does not add a parallel/duplicate permission check.
 *   3. Unauthorized → redirect away. Not signed in at all: to
 *      "/login?redirect=<path>", so LoginPage can send them back here
 *      after they sign in. Signed in but the wrong role (e.g. a
 *      student hitting an admin route): to Vault (ACCESS_DENIED_REDIRECT
 *      below) — a login form would be confusing for someone who's
 *      already authenticated, and Vault is where they already belong
 *      (Milestone 3.2 live-test, Issue 2 — this used to go Home instead;
 *      see ACCESS_DENIED_REDIRECT's own comment for why that changed).
 *      `createAdminLayout()` resolves to `null` either way, so the
 *      calling page knows to render nothing further.
 *
 * This module is the one exception to components/README.md's "never
 * import a services/*.service.js module directly" rule — that rule
 * is for the dumb, content-agnostic pieces in components/dashboard/.
 * A layout that owns a route guard is the same kind of caller a page
 * controller is, so it talks to the service layer the same way
 * pages/vault/VaultPage.js's own README example does.
 * ─────────────────────────────────────────────────────────────────
 */

import { getCurrentUser, signOut } from '../services/auth.service.js';
import { canAccessRoute, getUserRole } from '../services/permissions.service.js';
import { ROLE_LABELS } from '../config/roles.config.js';
import { ROUTES } from '../config/routes.config.js';
import { createElement, on } from '../utils/dom.js';
import { logger } from '../utils/logger.js';
import { createSidebar } from '../components/dashboard/Sidebar.js';
import { createTopbar } from '../components/dashboard/Topbar.js';

const HOME_REDIRECT = '/'; // logout destination only — unchanged by the Issue 2 fix below
const LOGIN_REDIRECT = '/login';

// Bug fix (Milestone 3.2 live-test, Issue 2): a signed-in user who fails
// the role check (e.g. a student hitting an admin route) used to land on
// HOME_REDIRECT ('/') — a jarring bounce to a totally different part of
// the app. Sending them to Vault instead — where any signed-in student
// already belongs — was the reviewer's explicit preference. This is
// intentionally a *separate* constant from HOME_REDIRECT, not a
// repurposing of it: logout (below) still correctly goes Home.
const ACCESS_DENIED_REDIRECT = ROUTES.VAULT.historyPath || ROUTES.VAULT.path;

/**
 * Milestone 2.3, Part 3 ("avoid re-fetching or rebuilding UI
 * unnecessarily") / Part 9 ("avoid duplicate API/service calls"):
 * every admin page's mount() calls createAdminLayout() again on its
 * own, so without this cache, a Sidebar click swapping between two
 * admin pages (services/router.service.js's client-side path,
 * unchanged by this milestone) would call getCurrentUser() fresh on
 * every single navigation — the exact redundant per-navigation call
 * those two Parts ask to avoid.
 *
 * Cached per DOCUMENT via a plain module-level variable — nothing
 * fancier is needed because a real page load (a fresh `<script
 * type="module">` evaluation) already resets it for free. That's the
 * correct boundary: a client-side swap between two already-open admin
 * pages should reuse one session check; a genuinely fresh document —
 * a hard refresh, a direct link, or arriving from a completely
 * different real page — should always re-verify, and sign-out
 * (below) already forces a real navigation, so it never needs to
 * clear this by hand.
 *
 * Milestone 3.2: this now does real work on every fresh document —
 * getCurrentUser() is server-validated (see auth.service.js), so this
 * is also where an expired/revoked session gets caught for the
 * Admin Console specifically, on top of the local-only restore
 * services/auth.service.js#initAuth() already does app-wide.
 */
let _cachedUserPromise = null;
function getCachedCurrentUser() {
  if (!_cachedUserPromise) {
    _cachedUserPromise = getCurrentUser();
  }
  return _cachedUserPromise;
}

/**
 * @param {{ route: object, activeRouteId: string }} options
 *   `route` is one of the entries from config/routes.config.js (e.g.
 *   ROUTES.ADMIN_DASHBOARD) — passed straight to canAccessRoute().
 *   `activeRouteId` is the matching sidebar item id to highlight.
 *
 * @returns {Promise<{
 *   el: HTMLElement,
 *   contentEl: HTMLElement,
 *   user: object,
 *   destroy: () => void,
 * } | null>}  null means access was denied and the caller already
 *             redirected away — render nothing further.
 */
export async function createAdminLayout({ route, activeRouteId } = {}) {
  const user = await getCachedCurrentUser();

  if (!canAccessRoute(user, route)) {
    logger.warn('[AdminLayout] Access denied for /admin route — redirecting.', route?.id);
    const target = user
      ? ACCESS_DENIED_REDIRECT
      : `${LOGIN_REDIRECT}?redirect=${encodeURIComponent(window.location.pathname)}`;
    window.location.replace(target);
    return null;
  }

  const cleanups = [];

  const shell = createElement('div', { classNames: ['admin-shell'] });

  const overlay = createElement('button', {
    classNames: ['admin-sidebar-overlay'],
    attrs: { type: 'button', 'aria-label': 'Close navigation sidebar', tabindex: '-1' },
  });

  const sidebar = createSidebar({ activeRouteId });

  const main = createElement('div', { classNames: ['admin-main'] });

  const roleKey = getUserRole(user);
  const roleLabel = ROLE_LABELS[roleKey] || 'Admin';
  const displayName = user?.user_metadata?.full_name || user?.email || 'Signed in';

  const closeSidebar = () => shell.classList.remove('is-sidebar-open');
  const toggleSidebar = () => shell.classList.toggle('is-sidebar-open');

  const topbar = createTopbar({
    displayName,
    email: user?.email || '',
    roleLabel,
    roleKey,
    onToggleSidebar: toggleSidebar,
    onLogout: async () => {
      await signOut();
      window.location.href = HOME_REDIRECT;
    },
  });

  const contentEl = createElement('main', {
    classNames: ['admin-content'],
    attrs: { id: 'admin-content' },
  });

  cleanups.push(on(overlay, 'click', closeSidebar));

  // Closing the mobile drawer after a nav link is tapped keeps the
  // overlay from lingering once the next page has loaded.
  cleanups.push(on(sidebar, 'click', (e) => {
    if (e.target.closest('a')) closeSidebar();
  }));

  main.appendChild(topbar.el);
  main.appendChild(contentEl);

  shell.appendChild(overlay);
  shell.appendChild(sidebar);
  shell.appendChild(main);

  return {
    el: shell,
    contentEl,
    user,
    destroy: () => {
      cleanups.forEach((unsub) => unsub());
      topbar.destroy();
    },
  };
}

export default createAdminLayout;

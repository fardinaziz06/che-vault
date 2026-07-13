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
 *   3. Unauthorized (signed-out, student, invalid role, etc.) →
 *      redirect to "/". `createAdminLayout()` resolves to `null` so
 *      the calling page knows to render nothing further.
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
import { createElement, on } from '../utils/dom.js';
import { logger } from '../utils/logger.js';
import { createSidebar } from '../components/dashboard/Sidebar.js';
import { createTopbar } from '../components/dashboard/Topbar.js';

const SIGNED_OUT_REDIRECT = '/';

// ─────────────────────────────────────────────────────────────────
// 🚧 TEMPORARY DEV-ONLY AUTH BYPASS — Phase 4.2 🚧
// Authentication is not implemented in the UI yet (no login screen,
// no session bootstrap calling auth.service.js#initAuth()), so the
// real guard documented above — getCurrentUser() + canAccessRoute()
// — always resolves to "no user" and redirects every /admin page
// back to "/". That makes the Admin Console impossible to open or
// build against locally, so it is switched off here, behind a single
// flag, for local development only.
//
// TODO(auth): Remove this entire block (DEV_BYPASS_AUTH,
// DEV_MOCK_ADMIN_USER) and the `if (DEV_BYPASS_AUTH)` branch inside
// createAdminLayout() below once real authentication (login screen +
// session bootstrap) is implemented. Do NOT ship this to production —
// if this file is ever deployed before the real guard is restored,
// set DEV_BYPASS_AUTH = false first.
// ─────────────────────────────────────────────────────────────────
const DEV_BYPASS_AUTH = true;

/**
 * Fake Supabase-shaped user, present only so downstream reads —
 * getUserRole()/canAccessRoute() (app_metadata.role) and the
 * uploadedBy lookup in AdminResourcesPage.js (user_metadata.full_name
 * / email) — see a real-looking Super Admin instead of null.
 */
const DEV_MOCK_ADMIN_USER = Object.freeze({
  id: 'dev-mock-super-admin',
  email: 'dev@chevault.local',
  app_metadata: Object.freeze({ role: 'super_admin' }),
  user_metadata: Object.freeze({ full_name: 'Dev Super Admin (mock)' }),
});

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
  // TODO(auth): delete this `if (DEV_BYPASS_AUTH)` branch — see the
  // DEV-ONLY AUTH BYPASS notice above. The `else` is the original,
  // untouched guard and is exactly what should remain once real auth
  // lands.
  let user;
  if (DEV_BYPASS_AUTH) {
    logger.warn(
      '[AdminLayout] 🚧 DEV AUTH BYPASS ACTIVE — rendering with a mock super_admin user, no login required. ' +
      'Set DEV_BYPASS_AUTH = false in layouts/AdminLayout.js once real authentication exists.'
    );
    user = DEV_MOCK_ADMIN_USER;
  } else {
    user = await getCurrentUser();

    if (!canAccessRoute(user, route)) {
      logger.warn('[AdminLayout] Access denied for /admin route — redirecting.', route?.id);
      window.location.replace(SIGNED_OUT_REDIRECT);
      return null;
    }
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
      window.location.href = SIGNED_OUT_REDIRECT;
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

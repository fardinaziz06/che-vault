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
  const user = await getCurrentUser();

  if (!canAccessRoute(user, route)) {
    logger.warn('[AdminLayout] Access denied for /admin route — redirecting.', route?.id);
    window.location.replace(SIGNED_OUT_REDIRECT);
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

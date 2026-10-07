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
 *   3. Unauthorized → two different outcomes depending on *why*.
 *      Not signed in at all: redirect to "/login?redirect=<path>", so
 *      LoginPage can send them back here after they sign in — a
 *      session-less visitor has nothing here to see in place.
 *      Signed in but the wrong role (e.g. a student hitting an admin
 *      route): render components/dashboard/AccessRestrictedScreen.js
 *      into `container` instead of redirecting — pre-launch fix #2.
 *      This used to be a `window.location.replace()` bounce to Vault
 *      (ACCESS_DENIED_REDIRECT below, unchanged as *where* "Return to
 *      Vault" on that screen goes) — correct security-wise (nothing
 *      admin-only ever rendered either way) but, from the visitor's
 *      side, indistinguishable from "Loading… " flashing and then
 *      silently reloading them back to Vault with no explanation.
 *      `createAdminLayout()` resolves to `null` in both cases, so the
 *      calling page's existing `if (!layout) return;` still means
 *      "render nothing further" either way — it doesn't need to know
 *      or care which of the two just happened.
 *
 * This module is the one exception to components/README.md's "never
 * import a services/*.service.js module directly" rule — that rule
 * is for the dumb, content-agnostic pieces in components/dashboard/.
 * A layout that owns a route guard is the same kind of caller a page
 * controller is, so it talks to the service layer the same way
 * pages/vault/VaultPage.js's own README example does.
 *
 * Admin Settings — Backend Integration phase: also fetches
 * services/settings.service.js#getSettings() (cached per document,
 * same shape as getCachedCurrentUser() below) to pass the persisted
 * Application Name into Topbar.js's brand mark — the most visible
 * "application-facing place" that name appears (Settings spec §8).
 * ─────────────────────────────────────────────────────────────────
 */

import { getCurrentUser, signOut } from '../services/auth.service.js';
import { canAccessRoute, getUserRole } from '../services/permissions.service.js';
import { getSettings } from '../services/settings.service.js';
import { ROLE_LABELS } from '../config/roles.config.js';
import { ROUTES } from '../config/routes.config.js';
import { APP_CONFIG } from '../config/app.config.js';
import { createElement, on, removeChildren } from '../utils/dom.js';
import { logger } from '../utils/logger.js';
import { createSidebar } from '../components/dashboard/Sidebar.js';
import { createTopbar } from '../components/dashboard/Topbar.js';
import { createAccessRestrictedScreen } from '../components/dashboard/AccessRestrictedScreen.js';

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
 * Same reasoning and same per-document caching shape as
 * getCachedCurrentUser() above, for the Application Name shown in the
 * topbar's brand mark (Admin Settings — Backend Integration phase):
 * every admin page navigation re-runs createAdminLayout(), so without
 * this, a Sidebar click between two admin pages would re-fetch
 * settings on every single navigation. getSettings() itself never
 * rejects (see services/settings.service.js — it resolves to its own
 * APP_CONFIG-derived fallback on any failure), so this can't leave
 * the topbar permanently stuck on a rejected promise either.
 */
let _cachedSettingsPromise = null;
function getCachedSettings() {
  if (!_cachedSettingsPromise) {
    _cachedSettingsPromise = getSettings();
  }
  return _cachedSettingsPromise;
}

/**
 * @param {{ route: object, activeRouteId: string, container: HTMLElement }} options
 *   `route` is one of the entries from config/routes.config.js (e.g.
 *   ROUTES.ADMIN_DASHBOARD) — passed straight to canAccessRoute().
 *   `activeRouteId` is the matching sidebar item id to highlight.
 *   `container` is the calling page's own `mount(container)` argument
 *   — needed here only for the "signed in, wrong role" denial case
 *   below, so AccessRestrictedScreen can render directly into it
 *   without every admin page having to handle that itself. Every
 *   existing caller already has this in scope; pre-launch fix #2 is
 *   the only reason it's newly threaded through here.
 *
 * @returns {Promise<{
 *   el: HTMLElement,
 *   contentEl: HTMLElement,
 *   user: object,
 *   destroy: () => void,
 * } | null>}  null means access was denied and the caller should
 *             render nothing further — AdminLayout has already either
 *             redirected to /login (no session) or rendered
 *             AccessRestrictedScreen into `container` (signed in,
 *             wrong role).
 */
export async function createAdminLayout({ route, activeRouteId, container } = {}) {
  const [user, settingsResult] = await Promise.all([getCachedCurrentUser(), getCachedSettings()]);
  const appName = settingsResult?.data?.appName || APP_CONFIG.appName;

  if (!canAccessRoute(user, route)) {
    if (!user) {
      // No session at all — a login form is the right place to send
      // them; unchanged from before pre-launch fix #2.
      logger.warn('[AdminLayout] Access denied for /admin route (no session) — redirecting to sign in.', route?.id);
      window.location.replace(`${LOGIN_REDIRECT}?redirect=${encodeURIComponent(window.location.pathname)}`);
      return null;
    }
    // Signed in, just the wrong role — render Access Restricted in
    // place instead of the old window.location.replace(ACCESS_DENIED_REDIRECT)
    // bounce (pre-launch fix #2). If a caller somehow didn't pass
    // `container` (shouldn't happen — every real caller does), fall
    // back to the old redirect rather than denying silently with
    // nothing on screen at all.
    logger.warn('[AdminLayout] Access denied for /admin route (insufficient role) — showing Access Restricted.', route?.id);
    if (container) {
      removeChildren(container);
      container.appendChild(createAccessRestrictedScreen({ returnHref: ACCESS_DENIED_REDIRECT }));
    } else {
      window.location.replace(ACCESS_DENIED_REDIRECT);
    }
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
    appName,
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

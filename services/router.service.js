/**
 * services/router.service.js
 * ─────────────────────────────────────────────────────────────────
 * A lightweight, framework-free client-side router built on top of
 * the History API and the route manifest in config/routes.config.js.
 *
 * Milestone 2.2 (Navigation Intelligence & Dynamic User Experience):
 * the dynamic-import-and-mount path documented below as a "future
 * phase" is now implemented — see _render(). It activates a
 * client-side, no-reload navigation ONLY when the destination
 * route's `rootId` (config/routes.config.js) already exists as an
 * element in the *current* document — i.e. only when the page being
 * left and the page being entered share the same mounted shell.
 * At the time, that was true only within the Admin Console (all six
 * admin pages mount into the same '#admin-app', via the same
 * layouts/AdminLayout.js — see components/dashboard/Sidebar.js, now
 * wired with `data-router-link`). It was deliberately NOT true
 * between, say, Home and Vault: those pages have genuinely different
 * chrome (the homepage's animated hero/canvas vs. Vault's plain
 * toolbar-driven layout) that milestone's spec explicitly said not to
 * redesign — see README.md's Milestone 2.2 section for the full
 * reasoning, which still holds; nothing in Milestone 2.3 revisits it.
 * Any route without a matching rootId in the current document (or
 * where the dynamic import/mount throws for any reason) falls
 * straight through to a real `window.location` navigation — this can
 * never trap a user behind a broken transition, and a direct link /
 * hard refresh to any route always still works, since every route
 * still resolves to a real static file.
 *
 * Milestone 2.3 (Single Page Application Conversion) — this
 * milestone's spec asks for the Admin-Console-only scope above to
 * become "every navigation, everywhere." Home and About still can't
 * join without redesigning them (same reasoning as Milestone 2.2,
 * unchanged — see README.md's Milestone 2.3 section for why that
 * scoping decision is being kept rather than revisited), but two
 * concrete things this milestone's own text calls for were genuinely
 * missing and are added here:
 *
 *   1. VAULT and SEARCH now share `rootId: 'library-app'`
 *      (config/routes.config.js), so this file's existing mechanism
 *      — unchanged since Milestone 2.2 — now also covers that pair,
 *      the same way it already covered the six admin pages. No new
 *      navigation *mechanism* was needed, only a second cluster of
 *      routes sharing a root.
 *   2. This file previously had no notion of "already on this page",
 *      scroll position, a loading indicator, or a last-visited route
 *      — see _render()'s "already there" guard, the scroll-position
 *      Map, and the components/common/AppShellChrome.js /
 *      services/navigationState.service.js integrations below, which
 *      exist for exactly those.
 *   3. _canActivate() now returns false and _render() redirects away
 *      (with a toast explaining why) instead of just logging a warning
 *      and silently going nowhere — needed once real auth (Milestone
 *      3.2) meant this guard could actually fire mid-session (e.g. a
 *      Sidebar click after the session expired), not just at initial
 *      page load. Milestone 3.2 live-test, Issue 2: this now splits by
 *      *why* it was blocked rather than sending every case to "/login"
 *      — no user at all still means "/login" ("your session has
 *      expired"), but a signed-in user the route just doesn't admit
 *      (e.g. a downgraded Admin) goes to Vault instead, with a message
 *      that doesn't wrongly claim their session expired.
 *
 * Route protection: _canActivate() below delegates to
 * services/permissions.service.js#canAccessRoute(), which reads each
 * route's `requiresAuth` / `minRole` / `requiredPermission` fields
 * from config/routes.config.js — unchanged by this milestone.
 *
 * How a page activates client-side navigation for itself:
 *   1. Give its root element the id in that route's `rootId` field.
 *   2. After the page's own initial `page.mount(root)` call, do:
 *
 *        import { router } from '../../services/router.service.js';
 *        router.setActivePage(page, root);
 *        router.init();
 *
 *   3. Mark the links that should navigate without a reload with
 *      `data-router-link` (in addition to a real `href` — the
 *      fallback below means the plain href always works too, so
 *      this is additive, not a replacement for it).
 * ─────────────────────────────────────────────────────────────────
 */

import { ROUTES, ROUTE_LIST, getRouteByPath } from '../config/routes.config.js';
import { getCurrentUser } from './auth.service.js';
import { canAccessRoute } from './permissions.service.js';
import { saveLastRoute } from './navigationState.service.js';
import { ensureAppShellChrome, playContentEnterTransition } from '../components/common/AppShellChrome.js';
import { logger } from '../utils/logger.js';

export class Router {
  constructor(routes = ROUTE_LIST) {
    this.routes = routes;
    // The currently-mounted page controller + the element it's mounted
    // into — tracked so a later client-side navigation can unmount()
    // the outgoing page before mounting the next one. Set by the
    // page's own bootstrap script via setActivePage() (see this
    // file's header) or, after the first client-side navigation, by
    // _render() itself.
    this._activePage = null;
    this._activeContainer = null;

    // Milestone 2.3:
    //   _activeRouteId  – the route id the page currently on screen
    //     corresponds to. Powers the "already there" guard below and
    //     is the key into _scrollPositions. Set by setActivePage()
    //     (resolved from the real, already-loaded URL) and kept in
    //     sync by every successful _render().
    //   _scrollPositions – in-memory only, on purpose: it only needs
    //     to survive a client-side swap within one already-loaded
    //     document (Admin's six pages, or the Vault/Search pair) —
    //     crossing between *documents* is a real navigation, which
    //     browsers already restore scroll position for natively.
    //     Persisting this to sessionStorage would just be tracking
    //     the same thing the browser already does for free, for
    //     cases this router doesn't even handle.
    //   _chrome – the shared nav-progress-bar / notification
    //     controller (components/common/AppShellChrome.js), created
    //     once per document on init().
    this._activeRouteId = null;
    this._scrollPositions = new Map();
    this._chrome = null;

    this._onPopState = this._onPopState.bind(this);
    this._onClick = this._onClick.bind(this);
  }

  /** Call once per page to activate link interception + back/forward support. */
  init() {
    this._chrome = ensureAppShellChrome();
    window.addEventListener('popstate', this._onPopState);
    document.addEventListener('click', this._onClick);
    logger.debug(`Router initialized with ${this.routes.length} routes.`);
  }

  destroy() {
    window.removeEventListener('popstate', this._onPopState);
    document.removeEventListener('click', this._onClick);
  }

  /**
   * Registers the page a bootstrap script already mounted the normal
   * way (every entry point still does its own initial
   * `page.mount(root)` — see this file's header). This just tells the
   * router what's currently on screen, so the *next* client-side
   * navigation knows what to unmount() first. Safe to skip — without
   * it, the router simply won't call unmount() before its first
   * navigation away from the page that skipped it, and the "already
   * there" guard / scroll memory below simply won't have anything to
   * compare against for that first navigation either.
   *
   * @param {import('../pages/common/BasePage.js').BasePage} page
   * @param {HTMLElement} container
   */
  setActivePage(page, container) {
    this._activePage = page;
    this._activeContainer = container;
    // Milestone 2.3 — resolved from the real URL the browser already
    // loaded (not assumed), so this is correct even if this page was
    // reached by a hard refresh / direct link / bookmark rather than
    // a client-side navigation.
    const currentRoute = getRouteByPath(window.location.pathname);
    this._activeRouteId = currentRoute?.id ?? null;
  }

  /** Programmatic navigation, e.g. router.navigate('/vault'). */
  async navigate(path) {
    return this._render(path, { pushState: true });
  }

  _onPopState() {
    this._render(window.location.pathname, { pushState: false });
  }

  /** Lets plain `<a href="/vault" data-router-link>` links use client-side navigation. */
  _onClick(event) {
    const link = event.target.closest?.('[data-router-link]');
    if (!link) return;
    const href = link.getAttribute('href');
    if (!href) return;
    event.preventDefault();
    this.navigate(href);
  }

  async _render(path, { pushState }) {
    const route = getRouteByPath(path);

    if (!route) {
      logger.warn(`No route registered for "${path}".`);
      return false;
    }

    // Milestone 2.3, spec Part 9 ("reduce unnecessary renders"): a
    // fresh link click to the exact route already on screen has
    // nothing to do. Only applies to real link clicks / navigate()
    // calls (pushState: true) — a popstate (back/forward) always
    // re-renders, since that's the browser telling us the history
    // position actually changed. None of this app's current
    // data-router-link links ever carry a query string (see
    // components/dashboard/Sidebar.js / pages/vault/VaultPage.js's
    // VAULT_HUB_LINKS / pages/search/index.html's back-link), so
    // comparing by route id alone is correct for every link that
    // exists today; a future query-string-carrying router-link
    // between two same-id views would need this guard revisited.
    if (pushState && route.id === this._activeRouteId) {
      logger.debug(`Already on "${route.title}" — skipping re-render.`);
      return true;
    }

    if (!(await this._canActivate(route))) {
      // Distinct from AdminLayout.js's own guard on the *initial* load
      // of an admin page (a hard refresh / direct link): this is the
      // *client-side* case — the Sidebar link the user just clicked
      // sits on a page that already rendered. Two different reasons
      // land here, and they're not the same problem:
      //   - no user at all: their session was valid a moment ago and
      //     has since expired or been revoked.
      //   - a user, just not one this route admits: e.g. an Admin's
      //     role got downgraded/revoked mid-session while they were
      //     already browsing between two admin pages. Not a session
      //     problem, so it shouldn't say "expired" — and Milestone 3.2
      //     live-test Issue 2's fix applies the same way here as it
      //     does to AdminLayout.js's initial-load guard: send them to
      //     Vault, not Home, and say so accurately.
      // Going nowhere silently would leave them on a stale page with
      // no explanation, so both cases still get a toast + redirect —
      // just the right message and destination for which one it was.
      const user = await getCurrentUser();
      if (user) {
        logger.warn(`Navigation to "${route.title}" was blocked — insufficient permissions.`);
        this._chrome?.notify("You don't have access to that page.", { type: 'error' });
        window.location.href = ROUTES.VAULT.historyPath || ROUTES.VAULT.path;
      } else {
        logger.warn(`Navigation to "${route.title}" was blocked — authentication required.`);
        this._chrome?.notify('Your session has expired — please sign in again.', { type: 'error' });
        window.location.href = `/login?redirect=${encodeURIComponent(route.historyPath || route.path)}`;
      }
      return false;
    }

    if (route.status !== 'implemented') {
      logger.warn(`Route "${route.title}" is planned but has no UI yet. Staying on the current page.`);
      return false;
    }

    // Fully static page (e.g. Home, About) — no controller to mount,
    // always a real navigation. Prefer `historyPath` when the route
    // has one (Final Stabilization sprint — About does now, purely to
    // avoid this project's static server's own redirect hop; see
    // config/routes.config.js's field reference). Otherwise fall back
    // to `/`+`file` — root-relative, so it's prefixed with '/' rather
    // than assigned as-is, since the browser would otherwise resolve
    // it relative to the *current* page's own directory, which breaks
    // for anything not already at the site root.
    if (!route.module) {
      window.location.href = route.historyPath || `/${route.file}`;
      return true;
    }

    // Client-side swap is only attempted when this route's mount
    // point already exists in the current document — see this file's
    // header for what that means in practice today (the Admin
    // Console, and the Vault/Search pair) and why it's the right
    // scope for this milestone.
    const container = route.rootId && document.getElementById(route.rootId);

    if (container) {
      this._chrome?.showProgress();

      try {
        // Remembers where the page being *left* was scrolled to, so
        // coming back via Back/Forward can restore it below — see
        // the constructor's note on _scrollPositions. No-op on the
        // very first client-side navigation of a session, when
        // _activeRouteId is still null.
        if (this._activeRouteId) {
          this._scrollPositions.set(this._activeRouteId, window.scrollY);
        }

        const { default: PageController } = await import(route.module);
        const nextPage = new PageController();

        this._activePage?.unmount?.(this._activeContainer);
        await nextPage.mount(container);

        this._activePage = nextPage;
        this._activeContainer = container;
        this._activeRouteId = route.id;

        if (pushState) {
          // historyPath (Milestone 2.3) is what actually survives a
          // refresh for routes where it differs from the shorter
          // `path` used as this route's lookup key everywhere else —
          // see config/routes.config.js's field reference.
          window.history.pushState({ routeId: route.id }, route.title, route.historyPath || route.path);
        }
        document.title = `${route.title} · ChE Vault`;

        // A fresh navigation starts at the top of the new view, same
        // as a real page load would (spec Part 2's "preserve scroll
        // *where appropriate*" — appropriate here means Back/Forward,
        // handled in the branch below, not a forward click into a
        // brand new page). Back/Forward instead restores wherever
        // this route was left scrolled to, if this session ever saved
        // one — falls back to the top if not (e.g. the first time
        // this route is visited this session).
        if (pushState) {
          window.scrollTo(0, 0);
        } else {
          const savedScrollY = this._scrollPositions.get(route.id);
          if (typeof savedScrollY === 'number') window.scrollTo(0, savedScrollY);
        }

        playContentEnterTransition(container);
        saveLastRoute(route);
        this._chrome?.hideProgress();

        logger.debug(`Navigated client-side to "${route.title}" (no page reload).`);
        return true;
      } catch (err) {
        // Never trap the user behind a broken client-side transition
        // — fall straight through to a real navigation below.
        this._chrome?.hideProgress();
        this._chrome?.notify(`Couldn't switch to ${route.title} instantly — reloading…`, { type: 'warning' });
        logger.warn(`Client-side navigation to "${route.title}" failed; falling back to a full page load.`, err);
      }
    }

    // No matching mount point in the current document (navigating in
    // from a differently-shelled page, e.g. Home -> Vault), or the
    // client-side attempt above failed. pushState was never called on
    // this path, so there's nothing to undo — a real navigation to
    // the route's real, redirect-free location: historyPath when set
    // (VAULT/SEARCH), otherwise `path` itself, which is already a
    // direct, real location for every other route that reaches this
    // branch (every ADMIN_* route — see config/routes.config.js's
    // field reference). `/`+`file` is kept as the last resort so this
    // can never dead-end even for a route manifest entry that somehow
    // has neither.
    window.location.href = route.historyPath || route.path || `/${route.file}`;
    return true;
  }

  async _canActivate(route) {
    if (!route.requiresAuth) return true;
    const user = await getCurrentUser();
    return canAccessRoute(user, route);
  }
}

/** Shared singleton — most pages can just import and use this directly. */
export const router = new Router();

export default router;

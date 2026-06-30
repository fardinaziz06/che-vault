/**
 * services/router.service.js
 * ─────────────────────────────────────────────────────────────────
 * A lightweight, framework-free client-side router built on top of
 * the History API and the route manifest in config/routes.config.js.
 *
 * Current status: this class is fully wired and usable, but planned
 * routes have no UI to mount yet. Calling `navigate()` on a planned
 * route logs a warning and does nothing, by design.
 *
 * How a future phase activates a new route:
 *   1. Build pages/<name>/index.html and pages/<name>/<Name>Page.js
 *      (the latter extending pages/common/BasePage.js).
 *   2. Flip that route's `status` to 'implemented' in
 *      config/routes.config.js.
 *   3. From that page's own <script type="module">, do:
 *
 *        import { router } from '../../services/router.service.js';
 *        router.init();
 *
 *   4. Inside `_render()` below, replace the placeholder dynamic
 *      import comment with the real mount logic once at least one
 *      non-static page exists, so it can be exercised end-to-end.
 *
 * Route protection: _canActivate() below delegates to
 * services/permissions.service.js#canAccessRoute(), which reads each
 * route's `requiresAuth` / `minRole` / `requiredPermission` fields
 * from config/routes.config.js. This is prep for future admin pages
 * — no dashboard UI is built in this phase, but the guard a future
 * Admin/Super-Admin-only page needs is already wired and testable.
 * ─────────────────────────────────────────────────────────────────
 */

import { ROUTE_LIST, getRouteByPath } from '../config/routes.config.js';
import { getCurrentUser } from './auth.service.js';
import { canAccessRoute } from './permissions.service.js';
import { logger } from '../utils/logger.js';

export class Router {
  constructor(routes = ROUTE_LIST) {
    this.routes = routes;
    this._onPopState = this._onPopState.bind(this);
    this._onClick = this._onClick.bind(this);
  }

  /** Call once per page to activate link interception + back/forward support. */
  init() {
    window.addEventListener('popstate', this._onPopState);
    document.addEventListener('click', this._onClick);
    logger.debug(`Router initialized with ${this.routes.length} routes.`);
  }

  destroy() {
    window.removeEventListener('popstate', this._onPopState);
    document.removeEventListener('click', this._onClick);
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

    if (!(await this._canActivate(route))) {
      logger.warn(`Navigation to "${route.title}" was blocked — authentication required.`);
      return false;
    }

    if (route.status !== 'implemented') {
      logger.warn(`Route "${route.title}" is planned but has no UI yet. Staying on the current page.`);
      return false;
    }

    if (pushState) {
      window.history.pushState({ routeId: route.id }, route.title, route.path);
    }
    document.title = `${route.title} · ChE Vault`;

    if (route.module) {
      // Future phases: dynamically import and mount the page controller.
      // const { default: PageController } = await import(route.module);
      // const page = new PageController();
      // await page.mount(document.getElementById('app-root'));
      logger.debug(`Would dynamically import and mount: ${route.module}`);
    } else {
      // Fully static page (e.g. the homepage) — use a normal navigation.
      window.location.href = route.file;
    }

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

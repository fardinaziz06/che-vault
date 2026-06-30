/**
 * pages/admin/AdminPlaceholderPage.js
 * ─────────────────────────────────────────────────────────────────
 * Generic controller shared by every admin sub-page that has no
 * functionality yet (Phase 3.5.1 — Vault Console Layout): Academic
 * Structure, Resource Manager, Archive Manager, User Management,
 * Settings. Each one is just `new AdminPlaceholderPage({ title,
 * route, activeRouteId, icon })` — see AdminAcademicPage.js etc. in
 * this same folder for the five thin subclasses routes.config.js's
 * `module` field points at.
 *
 * Renders: AdminLayout (sidebar + topbar) + a single "Page Title" /
 * "Coming Soon" panel. No CRUD, no uploads, no database queries —
 * those belong to later milestones.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createPlaceholderPanel } from '../../components/dashboard/PlaceholderPanel.js';
import { removeChildren } from '../../utils/dom.js';

export class AdminPlaceholderPage extends BasePage {
  /**
   * @param {{ title: string, route: object, activeRouteId: string, icon?: string }} options
   *   `route` is the matching entry from config/routes.config.js
   *   (e.g. ROUTES.ADMIN_ACADEMIC), passed straight through to the
   *   layout's route guard.
   */
  constructor({ title, route, activeRouteId, icon }) {
    super({ title });
    this.route = route;
    this.activeRouteId = activeRouteId;
    this.icon = icon;
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: this.route,
      activeRouteId: this.activeRouteId,
    });

    if (!layout) return; // unauthorized — already redirected to "/"
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);
    layout.contentEl.appendChild(createPlaceholderPanel({ title: this.title, icon: this.icon }));
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminPlaceholderPage;

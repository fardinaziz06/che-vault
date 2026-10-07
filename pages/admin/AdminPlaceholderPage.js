/**
 * pages/admin/AdminPlaceholderPage.js
 * ─────────────────────────────────────────────────────────────────
 * Generic controller shared by every admin sub-page that still has no
 * functionality yet. Originally (Phase 3.5.1 — Vault Console Layout)
 * this backed five pages; Academic Structure, Resource Manager, and
 * Archive Manager have each since gained a real, fully custom
 * controller of their own (AdminAcademicPage.js,
 * AdminResourcesPage.js, AdminArchivePage.js — none of them extend
 * this class anymore). Only User Management and Settings still do:
 * `new AdminPlaceholderPage({ title, route, activeRouteId, icon })` —
 * see AdminUsersPage.js / AdminSettingsPage.js in this same folder.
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
      container,
    });

    // Denied: AdminLayout.js already handled it — redirected to
    // "/login" (no session) or rendered "Access Restricted" in
    // place inside `container` (signed in, just not admin/super
    // admin) — see createAdminLayout()'s own header.
    if (!layout) return;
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

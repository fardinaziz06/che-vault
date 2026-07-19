/**
 * pages/admin-dashboard/AdminDashboardPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the Admin Dashboard home page (`/admin`) — nav-facing
 * name renamed to "Management Center" in Milestone 2.1 (Unified
 * Navigation & Application Architecture); see config/routes.config.js
 * for the canonical title this mirrors. Unchanged: the route id
 * ('admin-dashboard'), the URL ('/admin'), and everything this page
 * renders — the on-page heading below was already just "Dashboard"
 * (see mount()), matching components/dashboard/Sidebar.js's own
 * "Dashboard" landing item within the console, so no functional or
 * visual change was needed there.
 *
 * Implemented in Phase 3.5.1 (Vault Console Layout). This phase
 * builds layout only — the route guard, sidebar, topbar, and a grid
 * of placeholder statistic cards. No CRUD, no uploads, no database
 * queries: every stat value below is a static placeholder. Wiring
 * these to services/stats.service.js (and the other manager pages
 * to their respective services) is explicitly out of scope and left
 * to a future milestone.
 *
 * Route protection is handled by layouts/AdminLayout.js, which calls
 * services/permissions.service.js#canAccessRoute() — the same guard
 * services/router.service.js was already wired to call. Admin and
 * Super Admin pass; everyone else (including signed-out visitors) is
 * redirected to "/" before any dashboard markup is built.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createStatGrid } from '../../components/dashboard/StatCard.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';

/**
 * Placeholder-only — Milestone check (Phase 3.5.1): "No database
 * connection yet." Replace with a real services/stats.service.js
 * call in a future milestone.
 */
const PLACEHOLDER_STATS = Object.freeze([
  { label: 'Total Resources', value: 0, icon: '📄' },
  { label: 'Subjects', value: 0, icon: '🎓' },
  { label: 'Semesters', value: 0, icon: '🗂️' },
  { label: 'Users', value: 0, icon: '👥' },
  { label: 'Archives', value: 0, icon: '🗄️' },
]);

export class AdminDashboardPage extends BasePage {
  constructor() {
    super({ title: 'Management Center' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_DASHBOARD,
      activeRouteId: 'admin-dashboard',
    });

    if (!layout) return; // unauthorized — already redirected to "/"
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Dashboard' }));
    header.appendChild(createElement('p', {
      text: 'Overview of ChE Vault — live numbers are coming in a future milestone.',
    }));

    layout.contentEl.appendChild(header);
    layout.contentEl.appendChild(createStatGrid(PLACEHOLDER_STATS));
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminDashboardPage;

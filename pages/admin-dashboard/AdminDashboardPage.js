/**
 * pages/admin-dashboard/AdminDashboardPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for the Admin Dashboard home page (`/admin`) — nav-facing
 * name "Management Center" (Milestone 2.1); see config/routes.config.js
 * for the canonical title this mirrors. Route id ('admin-dashboard')
 * and URL ('/admin') unchanged.
 *
 * Milestone 3.3 (§2.5 / §8 — stats preparation): the five stat cards
 * are wired to a real services/stats.service.js#getVaultStats() call
 * — a single RPC round-trip (010_vault_stats_rpc.sql) — instead of
 * PLACEHOLDER_STATS. If the call fails (most likely because that
 * migration hasn't been run against this Supabase project yet — see
 * this milestone's final report's "remaining manual steps"), every
 * card falls back to 0 with a "Couldn't load" note rather than
 * throwing or leaving the page blank.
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
import { getVaultStats } from '../../services/index.js';
import { logger } from '../../utils/logger.js';

/** Shown in place of a real number for any card whose stat couldn't be loaded — see mount() below. */
const LOAD_FAILED_NOTE = "Couldn't load";

export class AdminDashboardPage extends BasePage {
  constructor() {
    super({ title: 'Management Center' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_DASHBOARD,
      activeRouteId: 'admin-dashboard',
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

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Dashboard' }));
    header.appendChild(createElement('p', { text: 'Overview of ChE Vault.' }));
    layout.contentEl.appendChild(header);

    const result = await getVaultStats();
    if (!result.success) {
      logger.warn('[AdminDashboardPage] Failed to load vault stats:', result.error);
    }
    const stats = result.success ? result.data : null;
    const note = result.success ? 'Live' : LOAD_FAILED_NOTE;

    const statCards = [
      { label: 'Total Resources', value: stats?.total_resources ?? 0, icon: '📄' },
      { label: 'Subjects', value: stats?.subjects ?? 0, icon: '🎓' },
      { label: 'Semesters', value: stats?.semesters ?? 0, icon: '🗂️' },
      { label: 'Users', value: stats?.users ?? 0, icon: '👥' },
      { label: 'Archives', value: stats?.archives ?? 0, icon: '🗄️' },
    ].map((stat) => ({ ...stat, note }));

    layout.contentEl.appendChild(createStatGrid(statCards));
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminDashboardPage;

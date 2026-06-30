/**
 * pages/admin/AdminAcademicPage.js
 * ─────────────────────────────────────────────────────────────────
 * Controller for /admin/academic — the Academic Manager page.
 *
 * Phase 3.5.2A (Academic Years UI): renders the "Academic Years"
 * panel (components/dashboard/AcademicYearsPanel.js) — a table of
 * academic years with placeholder Edit/Delete actions and an "Add
 * Academic Year" button. Row data comes from
 * config/academic.config.js's ACADEMIC_STRUCTURE (already-frozen,
 * code-owned programme metadata — 4 years, 2 semesters each), with a
 * static 'Active' status placeholder layered on top, since live
 * status isn't tracked anywhere yet.
 *
 * Still UI-only, same as Phase 3.5.1: no database queries, no CRUD,
 * no validation, no forms, no semesters/subjects management. The
 * Add/Edit/Delete controls below are wired to no-op handlers that
 * just log — services/academic.service.js integration is explicitly
 * left to a future milestone.
 *
 * Route protection, sidebar, and topbar are unchanged — handled by
 * layouts/AdminLayout.js exactly as before.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createAcademicYearsPanel } from '../../components/dashboard/AcademicYearsPanel.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ACADEMIC_STRUCTURE } from '../../config/academic.config.js';
import { logger } from '../../utils/logger.js';

/**
 * Placeholder-only — Milestone check (Phase 3.5.2A): "Use placeholder
 * data only (no database yet)." Status is hardcoded to 'Active' for
 * every row since nothing currently tracks a year's real status; the
 * year label/semester count are derived from the existing frozen
 * ACADEMIC_STRUCTURE rather than re-typed by hand.
 *
 * Replace with a real services/academic.service.js call in a future
 * milestone (e.g. once `academic_years` is queryable).
 */
function getPlaceholderAcademicYears() {
  return ACADEMIC_STRUCTURE.years.map((year) => ({
    id: year.yearNumber,
    year: year.label,
    status: 'Active',
    semesters: year.semesters.length,
  }));
}

export class AdminAcademicPage extends BasePage {
  constructor() {
    super({ title: 'Academic Structure' });
    this._layout = null;
  }

  async mount(container) {
    const layout = await createAdminLayout({
      route: ROUTES.ADMIN_ACADEMIC,
      activeRouteId: 'admin-academic',
    });

    if (!layout) return; // unauthorized — already redirected to "/"
    this._layout = layout;

    removeChildren(container);
    container.appendChild(layout.el);

    const header = createElement('div', { classNames: ['admin-page-header'] });
    header.appendChild(createElement('h1', { text: 'Academic Structure' }));
    header.appendChild(createElement('p', {
      text: 'Manage academic years — semesters and subjects come in a future milestone.',
    }));

    layout.contentEl.appendChild(header);

    layout.contentEl.appendChild(createAcademicYearsPanel({
      years: getPlaceholderAcademicYears(),
      onAddYear: () => logger.info('[AdminAcademicPage] "Add Academic Year" clicked — no-op placeholder.'),
      onEdit: (row) => logger.info('[AdminAcademicPage] "Edit" clicked — no-op placeholder.', row.year),
      onDelete: (row) => logger.info('[AdminAcademicPage] "Delete" clicked — no-op placeholder.', row.year),
    }));
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminAcademicPage;

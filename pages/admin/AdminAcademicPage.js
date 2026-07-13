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
 *
 * Phase 3.5.2B (Academic Navigation Switching): the three-button
 * section nav introduced in 3.5.2A (Academic Years / Semesters /
 * Subjects) is no longer inert. Clicking a button now performs
 * simple client-side tab switching — see createAcademicTabPanel()
 * and the click handler wired up in mount() — swapping the single
 * content panel below for that section and restyling all three nav
 * buttons in place via setAcademicSectionNavButtonActive(). Still no
 * routing involved: this is local state inside mount(), gone on
 * unmount(), same as everything else on this page.
 *
 * "Academic Years" is still the default active tab and still renders
 * the exact same AcademicYearsPanel as Phase 3.5.2A. "Semesters" and
 * "Subjects" render a simple "Coming in the next milestone" panel via
 * the existing components/dashboard/PlaceholderPanel.js (the same
 * shared component AdminPlaceholderPage.js uses for every other
 * not-yet-built admin section) — no new components, no real
 * Semester/Subject management, no forms.
 *
 * Phase 3.5.3A (Semester Management UI): the "Semesters" tab no
 * longer renders the shared PlaceholderPanel. It now renders the new
 * components/dashboard/SemestersPanel.js — a real table (Semester /
 * Type / Academic Year / Status / Actions) over four hand-typed
 * placeholder rows, with an "Add Semester" button and per-row
 * Edit/Delete buttons. All three are still no-op handlers that only
 * log, exactly like the Academic Years panel's — no CRUD, no forms,
 * no database. "Academic Years" and "Subjects" are untouched: Years
 * still renders AcademicYearsPanel, Subjects still renders
 * PlaceholderPanel.
 *
 * Phase 3.5.4A (Subject Management UI): the "Subjects" tab no longer
 * renders the shared PlaceholderPanel either. It now renders the new
 * components/dashboard/SubjectsPanel.js — a real table (Code /
 * Subject Name / Semester / Credits / Type / Actions) over four
 * hand-typed placeholder rows, with an "Add Subject" button and
 * per-row Edit/Delete buttons. All three are still no-op handlers
 * that only log, exactly like the Academic Years and Semesters
 * panels' — no CRUD, no forms, no database. "Academic Years" and
 * "Semesters" are untouched: Years still renders AcademicYearsPanel,
 * Semesters still renders SemestersPanel.
 *
 * Phase 3.5.3B-1 (Add Semester Dialog — UI Only): the Semesters
 * tab's "+ Add Semester" button now opens a real dialog —
 * components/dashboard/AddSemesterDialog.js — instead of only
 * firing a no-op callback. This page still owns no dialog state
 * itself: SemestersPanel.js creates the dialog and appends/removes
 * it. The only change here is one more placeholder callback,
 * onAddSemesterSubmit, for the dialog's own "Add Semester" button —
 * which, like every other callback on this page, just logs; nothing
 * is saved. "Academic Years" and "Subjects" are untouched.
 *
 * Phase 3.5.3B-2 (Add Semester Logic): the dialog's "Add Semester"
 * button really appends a new row to the Semesters table now — but
 * that row, and the list it's appended to, live entirely inside
 * components/dashboard/SemestersPanel.js's own local state, per that
 * milestone's "local component state only" scope. Nothing changes
 * here except what onAddSemesterSubmit logs: it now receives the row
 * that was just added (locally, in memory) instead of firing with no
 * arguments, so the log line reflects that instead of the previous
 * "no-op placeholder, nothing saved". getPlaceholderSemesters() below
 * is unchanged — it still seeds the table's four *initial* rows every
 * time this tab is (re)built, so anything added locally during a
 * Semesters session is gone if the user switches tabs away and back,
 * same as all other local state on this page. "Academic Years" and
 * "Subjects" are untouched.
 *
 * Phase 3.5.4B-1 (Add Subject Dialog — UI Only): the Subjects tab's
 * "+ Add Subject" button now opens a real dialog —
 * components/dashboard/AddSubjectDialog.js — instead of only firing a
 * no-op callback, mirroring Phase 3.5.3B-1 above but for Subjects.
 * This page still owns no dialog state itself: SubjectsPanel.js
 * creates the dialog and appends/removes it. The only change here is
 * one more placeholder callback, onAddSubjectSubmit, for the dialog's
 * own "Add Subject" button — which, like every other callback on this
 * page, just logs; nothing is saved, and SubjectsPanel.js still has
 * no local state of its own (that's future-milestone work). "Academic
 * Years" and "Semesters" are untouched.
 *
 * Phase 3.5.4B-2 (Add Subject Logic): the dialog's "Add Subject"
 * button really appends a new row to the Subjects table now — but
 * that row, and the list it's appended to, live entirely inside
 * components/dashboard/SubjectsPanel.js's own local state, per that
 * milestone's "local component state only" scope. Nothing changes
 * here except what onAddSubjectSubmit logs: it now receives the row
 * that was just added (locally, in memory) instead of firing with no
 * arguments, so the log line reflects that instead of the previous
 * "no-op placeholder, nothing saved". getPlaceholderSubjects() below
 * is unchanged — it still seeds the table's four *initial* rows every
 * time this tab is (re)built, so anything added locally during a
 * Subjects session is gone if the user switches tabs away and back,
 * same as all other local state on this page. "Academic Years" and
 * "Semesters" are untouched.
 *
 * Stabilization Pass (Academic Years CRUD fix): the 'Academic Years'
 * branch below now mirrors the 'Semesters' / 'Subjects' branches
 * above it — "Add Academic Year" opens a real dialog instead of
 * firing a no-op, and there's a new onAddYearSubmit logging hook for
 * once a year has actually been added (locally, in memory) by
 * components/dashboard/AcademicYearsPanel.js, which now owns real
 * Create/Edit/Delete logic of its own — see that file's own header
 * for the fix in full. getPlaceholderAcademicYears() below is
 * unchanged — it still seeds the table's four *initial* rows every
 * time this tab is (re)built, same as the other two sections'
 * placeholder data. "Semesters" and "Subjects" are untouched.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createAcademicYearsPanel } from '../../components/dashboard/AcademicYearsPanel.js';
import { createSemestersPanel } from '../../components/dashboard/SemestersPanel.js';
import { createSubjectsPanel } from '../../components/dashboard/SubjectsPanel.js';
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

/**
 * Placeholder-only — Milestone check (Phase 3.5.3A): "Populate the
 * table using placeholder data only." These four rows are hand-typed
 * to match the milestone spec's example rows exactly, rather than
 * generated from config/academic.config.js's ACADEMIC_STRUCTURE:
 * that structure has no notion of a semester's status yet, and
 * mapping over its full 8-semester list would go beyond the four
 * example rows the spec calls for.
 *
 * Replace with a real services/academic.service.js call in a future
 * milestone (e.g. once `semesters` is queryable and has a real
 * status column).
 */
function getPlaceholderSemesters() {
  return [
    { id: 1, semester: 'Semester 1', type: 'Odd', year: 'Year 1', status: 'Active' },
    { id: 2, semester: 'Semester 2', type: 'Even', year: 'Year 1', status: 'Active' },
    { id: 3, semester: 'Semester 3', type: 'Odd', year: 'Year 2', status: 'Planned' },
    { id: 4, semester: 'Semester 4', type: 'Even', year: 'Year 2', status: 'Planned' },
  ];
}

/**
 * Placeholder-only — Milestone check (Phase 3.5.4A): "Use placeholder
 * data only." These four rows are hand-typed to match the milestone
 * spec's example rows exactly, rather than generated from
 * config/academic.config.js's ACADEMIC_STRUCTURE: per that file's own
 * header comment, individual subjects/courses intentionally live in
 * Supabase rather than in code-owned config, so there's nothing there
 * to map over yet.
 *
 * Replace with a real services/academic.service.js call in a future
 * milestone (e.g. getSubjectsBySemester(), which already exists but
 * is explicitly not wired up here).
 */
function getPlaceholderSubjects() {
  return [
    { id: 1, code: 'CHE101', name: 'Engineering Chemistry', semester: 'Semester 1', credits: 3.0, type: 'Theory' },
    { id: 2, code: 'CHE102L', name: 'Chemistry Sessional', semester: 'Semester 1', credits: 1.5, type: 'Sessional' },
    { id: 3, code: 'MATH101', name: 'Calculus I', semester: 'Semester 1', credits: 3.0, type: 'Theory' },
    { id: 4, code: 'PHY101', name: 'Engineering Physics', semester: 'Semester 1', credits: 3.0, type: 'Theory' },
  ];
}

/**
 * Section-nav labels, in display order. "Academic Years" (index 0) is
 * the default active tab. The label string itself doubles as the
 * section's identity — there are only three, fixed sections, so a
 * separate id concept would just be extra indirection.
 */
const ACADEMIC_SECTIONS = ['Academic Years', 'Semesters', 'Subjects'];

const ACADEMIC_NAV_BTN_BASE_STYLE = 'font-family:var(--ff-body);font-size:13.5px;font-weight:600;'
  + 'padding:9px 16px;border-radius:8px;cursor:pointer;white-space:nowrap;';
const ACADEMIC_NAV_BTN_ACTIVE_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);';
const ACADEMIC_NAV_BTN_INACTIVE_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);';

/**
 * Applies (or re-applies) the active/inactive inline look to a
 * section-nav button, plus aria-current. Phase 3.5.2A computed this
 * once at creation time; Phase 3.5.2B pulls it into its own function
 * so mount()'s click handler can restyle the existing buttons in
 * place when the active tab changes, instead of recreating them.
 */
function setAcademicSectionNavButtonActive(button, isActive) {
  button.style.cssText = ACADEMIC_NAV_BTN_BASE_STYLE
    + (isActive ? ACADEMIC_NAV_BTN_ACTIVE_STYLE : ACADEMIC_NAV_BTN_INACTIVE_STYLE);

  if (isActive) {
    button.setAttribute('aria-current', 'page');
  } else {
    button.removeAttribute('aria-current');
  }
}

/**
 * One button in the Academic Manager section nav. Styled inline
 * (rather than via styles/pages/admin.css) since this bar is expected
 * to be reworked once Semesters/Subjects get real pages of their own.
 */
function createAcademicSectionNavButton(label, isActive) {
  const button = createElement('button', {
    classNames: ['academic-subnav-btn'],
    attrs: { type: 'button' },
    text: label,
  });

  setAcademicSectionNavButtonActive(button, isActive);

  return button;
}

/**
 * Builds the single content panel for whichever section is active.
 * "Academic Years" renders the real, existing AcademicYearsPanel —
 * unchanged from Phase 3.5.2A. "Semesters" renders the real
 * SemestersPanel (Phase 3.5.3A) over four placeholder rows. "Subjects"
 * now renders the real SubjectsPanel (Phase 3.5.4A) over four more
 * placeholder rows, with its own "Add Subject" button and per-row
 * Edit/Delete buttons — no bespoke markup beyond that, no CRUD, no
 * forms.
 */
function createAcademicTabPanel(sectionLabel) {
  if (sectionLabel === 'Semesters') {
    return createSemestersPanel({
      semesters: getPlaceholderSemesters(),
      onAddSemester: () => logger.info('[AdminAcademicPage] "Add Semester" clicked — opening dialog (UI only).'),
      onAddSemesterSubmit: (row) => logger.info('[AdminAcademicPage] "Add Semester" submitted — added locally (not saved to a database).', row.semester),
      onEdit: (row) => logger.info('[AdminAcademicPage] "Edit" clicked — no-op placeholder.', row.semester),
      onDelete: (row) => logger.info('[AdminAcademicPage] "Delete" clicked — no-op placeholder.', row.semester),
    });
  }

  if (sectionLabel === 'Subjects') {
    return createSubjectsPanel({
      subjects: getPlaceholderSubjects(),
      onAddSubject: () => logger.info('[AdminAcademicPage] "Add Subject" clicked — opening dialog (UI only).'),
      onAddSubjectSubmit: (row) => logger.info('[AdminAcademicPage] "Add Subject" submitted — added locally (not saved to a database).', row.code),
      onEdit: (row) => logger.info('[AdminAcademicPage] "Edit" clicked — no-op placeholder.', row.code),
      onDelete: (row) => logger.info('[AdminAcademicPage] "Delete" clicked — no-op placeholder.', row.code),
    });
  }

  // 'Academic Years' — the default active tab. Stabilization Pass:
  // now mirrors the 'Semesters' / 'Subjects' branches above — "Add
  // Academic Year" opens a real dialog (AcademicYearsPanel.js's own
  // job) and onAddYearSubmit logs the row once it's actually been
  // added locally, same as onAddSemesterSubmit / onAddSubjectSubmit.
  return createAcademicYearsPanel({
    years: getPlaceholderAcademicYears(),
    onAddYear: () => logger.info('[AdminAcademicPage] "Add Academic Year" clicked — opening dialog (UI only).'),
    onAddYearSubmit: (row) => logger.info('[AdminAcademicPage] "Add Academic Year" submitted — added locally (not saved to a database).', row.year),
    onEdit: (row) => logger.info('[AdminAcademicPage] "Edit" clicked — no-op placeholder.', row.year),
    onDelete: (row) => logger.info('[AdminAcademicPage] "Delete" clicked — no-op placeholder.', row.year),
  });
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

    // Phase 3.5.2B: section nav + the one active content panel below
    // it. Both live entirely as local state inside this mount() call
    // — no routing, nothing persisted past unmount(). "Academic
    // Years" starts active, same as Phase 3.5.2A.
    let activeSection = ACADEMIC_SECTIONS[0];

    const subNav = createElement('nav', {
      classNames: ['academic-subnav'],
      attrs: {
        'aria-label': 'Academic structure sections',
        style: 'display:flex;align-items:center;gap:8px;margin:20px 0 24px;flex-wrap:wrap;',
      },
    });

    let activePanelEl = createAcademicTabPanel(activeSection);
    const navButtonsBySection = new Map();

    ACADEMIC_SECTIONS.forEach((label) => {
      const button = createAcademicSectionNavButton(label, label === activeSection);

      button.addEventListener('click', () => {
        if (label === activeSection) return; // already showing this section

        activeSection = label;
        navButtonsBySection.forEach((btn, btnLabel) => {
          setAcademicSectionNavButtonActive(btn, btnLabel === activeSection);
        });

        const nextPanelEl = createAcademicTabPanel(activeSection);
        layout.contentEl.replaceChild(nextPanelEl, activePanelEl);
        activePanelEl = nextPanelEl;
      });

      navButtonsBySection.set(label, button);
      subNav.appendChild(button);
    });

    layout.contentEl.appendChild(subNav);
    layout.contentEl.appendChild(activePanelEl);
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminAcademicPage;

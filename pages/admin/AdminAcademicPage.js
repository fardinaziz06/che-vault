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
 *
 * Milestone 3.3 (§3.3.2): the 'Subjects' branch is real now.
 * getPlaceholderSubjects() is gone; createAcademicTabPanel() is async
 * and, for 'Subjects', fetches services/academic.service.js#getAllSubjects()
 * + getAllSemesters() fresh every time that tab is (re)built — on
 * initial mount, on every tab-nav click into it, and after every
 * successful Add/Edit/Delete (renderActiveSection(), factored out of
 * the tab-click handler below so all three call sites share one
 * "fetch fresh, rebuild the panel, swap it in" path, the same pattern
 * pages/admin/AdminResourcesPage.js's own hub/category swap uses).
 * SubjectsPanel.js itself keeps no local state anymore — see that
 * file's own header for why. Deleting a subject also cleans up its
 * resources themselves; migration 026 makes subject links optional and
 * uses ON DELETE SET NULL so Vault resources survive subject metadata
 * removal. "Academic Years" and
 * "Semesters" are untouched — still local-state-only, matching the
 * plan's own reasoning ("may well be intentional... the 4-year/
 * 8-semester structure is fixed and already seeded") — see this
 * milestone's final report for the explicit deferral.
 * ─────────────────────────────────────────────────────────────────
 */

import { BasePage } from '../common/BasePage.js';
import { createAdminLayout } from '../../layouts/AdminLayout.js';
import { createAcademicYearsPanel } from '../../components/dashboard/AcademicYearsPanel.js';
import { createSemestersPanel } from '../../components/dashboard/SemestersPanel.js';
import { createSubjectsPanel } from '../../components/dashboard/SubjectsPanel.js';
import { ensureAppShellChrome } from '../../components/common/AppShellChrome.js';
import { createElement, removeChildren } from '../../utils/dom.js';
import { ROUTES } from '../../config/routes.config.js';
import { ACADEMIC_STRUCTURE, getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';
import {
  getAllSubjects,
  getAllSemesters,
  createSubject,
  updateSubject,
  deleteSubject,
} from '../../services/academic.service.js';
import { getResourcesBySubject } from '../../services/resource.service.js';
import { logger } from '../../utils/logger.js';

/**
 * Placeholder-only — Milestone check (Phase 3.5.2A): "Use placeholder
 * data only (no database yet)." Status is hardcoded to 'Active' for
 * every row since nothing currently tracks a year's real status; the
 * year label/semester count are derived from the existing frozen
 * ACADEMIC_STRUCTURE rather than re-typed by hand. The year label
 * itself goes through getYearDisplayLabel() (config/academic.config.js)
 * rather than reading `year.label` directly, so this table shows the
 * standardized "1st Year" ordinal form rather than that field's own
 * "Year 1" text (kept as-is on the config object since other code
 * still keys off it — see that helper's own doc comment).
 *
 * Replace with a real services/academic.service.js call in a future
 * milestone (e.g. once `academic_years` is queryable).
 */
function getPlaceholderAcademicYears() {
  return ACADEMIC_STRUCTURE.years.map((year) => ({
    id: year.yearNumber,
    year: getYearDisplayLabel(year.yearNumber),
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
    { id: 1, semester: getSemesterDisplayLabel(ACADEMIC_STRUCTURE.getSemesterByNumber(1)), type: 'Odd', year: '1st Year', status: 'Active' },
    { id: 2, semester: getSemesterDisplayLabel(ACADEMIC_STRUCTURE.getSemesterByNumber(2)), type: 'Even', year: '1st Year', status: 'Active' },
    { id: 3, semester: getSemesterDisplayLabel(ACADEMIC_STRUCTURE.getSemesterByNumber(3)), type: 'Odd', year: '2nd Year', status: 'Planned' },
    { id: 4, semester: getSemesterDisplayLabel(ACADEMIC_STRUCTURE.getSemesterByNumber(4)), type: 'Even', year: '2nd Year', status: 'Planned' },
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
 * "Academic Years" and "Semesters" are unchanged: local-state-only
 * panels over placeholder rows (see this file's Milestone 3.3 header
 * note for why those two stay out of scope). "Subjects" is real:
 * fetches the current subject + semester lists fresh every call and
 * wires the panel's callbacks to real academic.service.js writes,
 * each followed by `refresh()` — the same function passed back in —
 * so a successful write rebuilds this same tab with up-to-date data
 * (mirroring pages/admin/AdminResourcesPage.js's own
 * fetch-then-replace-the-active-panel pattern).
 *
 * Async now (only meaningfully so for 'Subjects' — the other two
 * branches still return synchronously, just wrapped by the `await`
 * at each call site below costing nothing when there's nothing to
 * wait for).
 *
 * @param {string} sectionLabel
 * @param {() => void} refresh - rebuilds and swaps in this same tab; passed to Subjects' write callbacks
 * @returns {Promise<HTMLElement>}
 */
async function createAcademicTabPanel(sectionLabel, refresh) {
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
    const [subjectsResult, semestersResult] = await Promise.all([getAllSubjects(), getAllSemesters()]);
    if (!subjectsResult.success) {
      logger.warn('[AdminAcademicPage] Failed to load subjects:', subjectsResult.error);
    }
    if (!semestersResult.success) {
      logger.warn('[AdminAcademicPage] Failed to load semesters for the Subject dialogs:', semestersResult.error);
    }
    const subjects = subjectsResult.success ? subjectsResult.data : [];
    const semesters = (semestersResult.success ? semestersResult.data : []).map((s) => ({
      id: s.id,
      // Derive the visible semester name from stable year/type/number
      // metadata. The persisted `label` column is deliberately not the
      // source of truth for presentation here.
      label: getSemesterDisplayLabel(s) || (Number.isFinite(s.academic_years?.year_number)
        ? getYearDisplayLabel(s.academic_years.year_number)
        : s.label),
    }));

    return createSubjectsPanel({
      subjects,
      semesters,
      onAddSubject: () => logger.info('[AdminAcademicPage] "Add Subject" clicked — opening dialog.'),
      onAddSubjectSubmit: async (values) => {
        const result = await createSubject(values);
        if (!result.success) {
          logger.warn('[AdminAcademicPage] "Add Subject" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't add the subject: ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminAcademicPage] Subject "${result.data.name}" created.`);
        refresh();
      },
      onEdit: (row) => logger.info('[AdminAcademicPage] "Edit" clicked — opening dialog.', row.subject_code),
      onEditSubmit: async ({ id, ...updates }) => {
        const result = await updateSubject(id, updates);
        if (!result.success) {
          logger.warn('[AdminAcademicPage] "Save Changes" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't save the changes: ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminAcademicPage] Subject "${result.data.name}" updated.`);
        refresh();
      },
      onDelete: (row) => logger.info('[AdminAcademicPage] "Delete" clicked — opening confirmation.', row.subject_code),
      onCountResourcesForSubject: async (row) => {
        const result = await getResourcesBySubject(row.id, { activeOnly: false });
        return result.success ? result.data.length : 0;
      },
      // Subjects are optional resource metadata in the folder-first Vault.
      // Migration 026 changes the resource FK to ON DELETE SET NULL, so
      // deleting a subject must NOT delete files or resource rows.
      onDeleteConfirm: async (row) => {
        const result = await deleteSubject(row.id);
        if (!result.success) {
          logger.warn('[AdminAcademicPage] "Delete" failed:', result.error);
          ensureAppShellChrome().notify(
            `Couldn't delete "${row.name}": ${result.error || 'please try again.'}`,
            { type: 'error' }
          );
          return;
        }
        logger.info(`[AdminAcademicPage] Subject "${row.name}" deleted.`);
        refresh();
      },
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
    header.appendChild(createElement('h1', { text: 'Academic Structure' }));
    header.appendChild(createElement('p', {
      text: 'Manage academic years, semesters, and subjects.',
    }));

    layout.contentEl.appendChild(header);

    // Section nav + the one active content panel below it. Both live
    // entirely as local state inside this mount() call — no routing,
    // nothing persisted past unmount(). "Academic Years" starts
    // active.
    let activeSection = ACADEMIC_SECTIONS[0];

    const subNav = createElement('nav', {
      classNames: ['academic-subnav'],
      attrs: {
        'aria-label': 'Academic structure sections',
        style: 'display:flex;align-items:center;gap:8px;margin:20px 0 24px;flex-wrap:wrap;',
      },
    });

    const navButtonsBySection = new Map();
    let activePanelEl = null;

    // Milestone 3.3: factored out of the tab-click handler so the
    // Subjects tab's write callbacks (onAddSubjectSubmit etc., above)
    // can call this same function after a successful write, rebuilding
    // this tab with fresh data — the exact same "fetch, build, swap"
    // path a plain tab-nav click already takes.
    const renderActiveSection = async () => {
      const nextPanelEl = await createAcademicTabPanel(activeSection, renderActiveSection);
      if (activePanelEl) {
        layout.contentEl.replaceChild(nextPanelEl, activePanelEl);
      } else {
        layout.contentEl.appendChild(nextPanelEl);
      }
      activePanelEl = nextPanelEl;
    };

    ACADEMIC_SECTIONS.forEach((label) => {
      const button = createAcademicSectionNavButton(label, label === activeSection);

      button.addEventListener('click', () => {
        if (label === activeSection) return; // already showing this section

        activeSection = label;
        navButtonsBySection.forEach((btn, btnLabel) => {
          setAcademicSectionNavButtonActive(btn, btnLabel === activeSection);
        });

        renderActiveSection();
      });

      navButtonsBySection.set(label, button);
      subNav.appendChild(button);
    });

    layout.contentEl.appendChild(subNav);
    await renderActiveSection();
  }

  unmount() {
    this._layout?.destroy();
    this._layout = null;
  }
}

export default AdminAcademicPage;

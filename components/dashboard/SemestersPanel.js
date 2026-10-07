/**
 * components/dashboard/SemestersPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Semesters" management panel for the Academic Manager page
 * (Phase 3.5.3A — Semester Management UI). UI only: a table of
 * semesters with placeholder Edit/Delete actions and an "Add
 * Semester" button. No data fetching, no CRUD, no validation, no
 * forms — those are explicitly out of scope for this phase. See
 * pages/admin/AdminAcademicPage.js, the controller that renders this
 * and owns the (placeholder) data + click callbacks.
 *
 * Follows the same convention as AcademicYearsPanel.js /
 * PlaceholderPanel.js: a factory function returning a plain
 * HTMLElement, content-agnostic (data + callbacks come in as props),
 * no services/*.service.js imports.
 *
 * Styling: inline, per the Phase 3.5.3A spec ("inline styling is
 * acceptable for this milestone") — rather than adding new rules to
 * styles/pages/admin.css, so this milestone only touches the two
 * files it needs to. Every value below is copied 1:1 from the
 * existing `.academic-years-*` rules in admin.css so this panel is
 * visually identical to the Academic Years panel. States that plain
 * CSS gets for free via `:hover` and `tbody tr:last-child` are
 * reproduced with small JS listeners instead (see applyHoverStyle()
 * and the isLastRow param below). A future milestone can promote
 * these to real `.semesters-*` classes in the stylesheet if wanted —
 * class names are already in place on every element for that.
 *
 * Phase 3.5.3B-1 (Add Semester Dialog — UI Only): the "+ Add
 * Semester" button still fires the existing onAddSemester callback,
 * and now also opens components/dashboard/AddSemesterDialog.js — a
 * self-contained modal with the four placeholder fields (Semester
 * Name, Type, Academic Year, Status) and Cancel / Add Semester
 * buttons. The dialog owns its own open/close lifecycle (Cancel,
 * backdrop click, and Escape all remove it); this panel only creates
 * it and appends it to its own root element. Still no CRUD, no
 * validation, no database: the dialog's "Add Semester" button is
 * wired to the new onAddSemesterSubmit callback, which — like every
 * other placeholder action on this page — only logs.
 *
 * Phase 3.5.3B-2 (Add Semester Logic): the dialog's "Add Semester"
 * submit no longer just logs and does nothing — this panel now keeps
 * its own local, in-memory copy of the semester list (seeded from the
 * `semesters` prop) and really appends to it. When the dialog submits
 * (handleAddSemesterSubmit(), wired up as its onSubmit), this panel
 * stamps the submitted values with a locally-generated id, appends
 * the resulting row to that local list, and re-renders `tbody` via
 * renderRows() so the new row shows up immediately — the dialog has
 * already closed itself by this point. Still local component state
 * only: no database, no services, no localStorage/sessionStorage, no
 * validation, and Edit/Delete are still the same no-op callbacks as
 * before.
 *
 * Phase 3.5.3B-3 (Edit Semester): the per-row "Edit" button is no
 * longer a no-op either. Clicking it still fires the page's onEdit
 * callback first, same as before (e.g. for logging), and now also
 * opens the new components/dashboard/EditSemesterDialog.js — a
 * sibling of AddSemesterDialog.js reusing the same styling, pre-filled
 * with that row's current values, titled "Edit Semester" with a "Save
 * Changes" submit in place of "Add Semester". When that dialog submits
 * (handleEditSubmit(), wired up as its onSubmit), this panel finds the
 * matching row in `currentSemesters` by id, replaces it in place, and
 * re-renders `tbody` via renderRows() so the change is visible
 * immediately — the dialog has already closed itself by this point.
 * Still local component state only: no database, no services, no
 * localStorage/sessionStorage, no validation. Delete is still the
 * same no-op callback as before.
 *
 * Phase 3.5.3B-4 (Delete Semester): the per-row "Delete" button is no
 * longer a no-op either. Clicking it still fires the page's onDelete
 * callback first, same as before (e.g. for logging), and now also
 * opens the new components/dashboard/DeleteConfirmationDialog.js — a
 * small, content-agnostic confirmation dialog (title "Delete
 * Semester", that row's own name interpolated into the message, a red
 * "Delete" in place of Add/Edit's teal submit) reusing the same
 * overlay/backdrop/Escape chrome as AddSemesterDialog.js /
 * EditSemesterDialog.js. "Cancel", the backdrop, and Escape all close
 * it without changing anything. Confirming (handleDeleteConfirm(),
 * wired up as its onConfirm) removes the row from `currentSemesters`
 * by id and re-renders `tbody` via renderRows() so it disappears
 * immediately — the dialog has already closed itself by this point.
 * Still local component state only: no database, no services, no
 * localStorage/sessionStorage, no validation.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createAddSemesterDialog } from './AddSemesterDialog.js';
import { createEditSemesterDialog } from './EditSemesterDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';

/**
 * @typedef {Object} SemesterRow
 * @property {string|number} id       - Stable row id (placeholder-only for now)
 * @property {string}        semester - e.g. '1st Year Odd Semester'
 * @property {string}        type     - e.g. 'Odd' | 'Even'
 * @property {string}        year     - e.g. '1st Year'
 * @property {string}        status   - e.g. 'Active' | 'Planned'
 */

// ── Inline style constants — copied 1:1 from styles/pages/admin.css's
// ── `.academic-years-*` rules (see file header above for why inline). ──

const PANEL_STYLE = 'background:var(--surface);border:1px solid var(--border);'
  + 'border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:16px;';

const HEADER_STYLE = 'display:flex;align-items:center;justify-content:space-between;'
  + 'gap:12px;flex-wrap:wrap;';

const HEADER_TITLE_STYLE = 'font-family:var(--ff-display);font-size:17px;font-weight:600;color:var(--text);';

const ADD_BTN_BASE_STYLE = 'display:flex;align-items:center;gap:8px;'
  + 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);color:var(--teal);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 14px;cursor:pointer;'
  + 'transition:background 0.15s ease;white-space:nowrap;';
const ADD_BTN_HOVER_STYLE = `${ADD_BTN_BASE_STYLE}background:rgba(93,202,165,0.2);`;

const ADD_BTN_ICON_STYLE = 'font-family:var(--ff-mono);font-size:15px;line-height:1;';

const TABLE_WRAP_STYLE = 'overflow-x:auto;';
const TABLE_STYLE = 'width:100%;border-collapse:collapse;min-width:600px;'; // 600 not 480: one more column than Academic Years

const TH_STYLE = 'text-align:left;padding:12px 14px;border-bottom:1px solid var(--border);'
  + 'font-family:var(--ff-mono);font-size:11px;letter-spacing:0.06em;text-transform:uppercase;'
  + 'color:var(--text3);font-weight:500;white-space:nowrap;';

const TD_BASE_STYLE = 'text-align:left;padding:12px 14px;font-size:14px;';
const TD_BORDER = 'border-bottom:1px solid var(--border);';
const TD_BORDER_LAST_ROW = 'border-bottom:none;'; // mirrors `tbody tr:last-child td`

const CELL_SEMESTER_TEXT_STYLE = 'color:var(--text);font-weight:500;';
const CELL_TYPE_STYLE = 'font-family:var(--ff-mono);color:var(--text2);';
const CELL_YEAR_STYLE = 'color:var(--text2);';

const STATUS_BADGE_BASE_STYLE = 'font-family:var(--ff-mono);font-size:11.5px;letter-spacing:0.04em;'
  + 'padding:4px 10px;border-radius:999px;border:1px solid var(--border2);color:var(--text2);'
  + 'white-space:nowrap;display:inline-block;';
/** Status vocabulary is placeholder-only (see getPlaceholderSemesters() in
 * AdminAcademicPage.js) — 'active' reuses the teal recipe from the Academic
 * Years badge; 'planned' is new, using the same amber already used for the
 * PlaceholderPanel's "Coming Soon" badge, at the same 12%/35% opacity recipe. */
const STATUS_BADGE_VARIANTS = {
  active: 'color:var(--teal);border-color:rgba(93,202,165,0.35);background:rgba(93,202,165,0.12);',
  planned: 'color:var(--amber);border-color:rgba(239,159,39,0.35);background:rgba(239,159,39,0.12);',
};

const ACTIONS_WRAP_STYLE = 'display:flex;align-items:center;gap:8px;';

const ACTION_BTN_BASE_STYLE = 'background:transparent;border:1px solid var(--border2);border-radius:7px;'
  + 'font-size:12.5px;font-weight:600;padding:6px 12px;cursor:pointer;'
  + 'transition:background 0.15s ease, border-color 0.15s ease;white-space:nowrap;';
const EDIT_BTN_STYLE = `${ACTION_BTN_BASE_STYLE}color:var(--blue);`;
const EDIT_BTN_HOVER_STYLE = `${EDIT_BTN_STYLE}background:rgba(55,138,222,0.12);border-color:rgba(55,138,222,0.35);`;
const DELETE_BTN_STYLE = `${ACTION_BTN_BASE_STYLE}color:var(--red);`;
const DELETE_BTN_HOVER_STYLE = `${DELETE_BTN_STYLE}background:rgba(226,67,74,0.12);border-color:rgba(226,67,74,0.35);`;

const EMPTY_CELL_STYLE = 'text-align:center;color:var(--text3);padding:32px 14px;';

/**
 * Swaps an element's full inline style between a base and a hover
 * string on mouseenter/mouseleave — a JS stand-in for the `:hover`
 * rule this panel would get for free from a stylesheet.
 */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/**
 * Builds a single <tr> for one semester row.
 *
 * @param {SemesterRow} row
 * @param {{ onEdit?: (row: SemesterRow) => void, onDelete?: (row: SemesterRow) => void }} handlers
 * @param {boolean} isLastRow - true for the table's final row, so its cells skip the border-bottom
 * @returns {HTMLTableRowElement}
 */
function createSemesterRow(row, { onEdit, onDelete } = {}, isLastRow = false) {
  const border = isLastRow ? TD_BORDER_LAST_ROW : TD_BORDER;

  const tr = createElement('tr', { classNames: ['semesters-row'] });
  tr.addEventListener('mouseenter', () => { tr.style.background = 'var(--bg3)'; });
  tr.addEventListener('mouseleave', () => { tr.style.background = ''; });

  const semesterCell = createElement('td', {
    classNames: ['semesters-cell-semester'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  semesterCell.appendChild(createElement('span', { attrs: { style: CELL_SEMESTER_TEXT_STYLE }, text: row.semester }));
  tr.appendChild(semesterCell);

  const typeCell = createElement('td', {
    classNames: ['semesters-cell-type'],
    attrs: { style: TD_BASE_STYLE + border + CELL_TYPE_STYLE },
    text: row.type,
  });
  tr.appendChild(typeCell);

  const yearCell = createElement('td', {
    classNames: ['semesters-cell-year'],
    attrs: { style: TD_BASE_STYLE + border + CELL_YEAR_STYLE },
    text: row.year,
  });
  tr.appendChild(yearCell);

  const statusCell = createElement('td', { attrs: { style: TD_BASE_STYLE + border } });
  const statusKey = String(row.status).toLowerCase();
  statusCell.appendChild(createElement('span', {
    classNames: ['semesters-status-badge', `semesters-status-badge--${statusKey}`],
    attrs: { style: STATUS_BADGE_BASE_STYLE + (STATUS_BADGE_VARIANTS[statusKey] ?? '') },
    text: row.status,
  }));
  tr.appendChild(statusCell);

  const actionsCell = createElement('td', {
    classNames: ['semesters-cell-actions'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  const actions = createElement('div', { classNames: ['semesters-actions'], attrs: { style: ACTIONS_WRAP_STYLE } });

  const editBtn = createElement('button', {
    classNames: ['semesters-action-btn', 'semesters-action-btn--edit'],
    attrs: { type: 'button', 'aria-label': `Edit ${row.semester}` },
    text: 'Edit',
  });
  applyHoverStyle(editBtn, EDIT_BTN_STYLE, EDIT_BTN_HOVER_STYLE);
  editBtn.addEventListener('click', () => onEdit?.(row));

  const deleteBtn = createElement('button', {
    classNames: ['semesters-action-btn', 'semesters-action-btn--delete'],
    attrs: { type: 'button', 'aria-label': `Delete ${row.semester}` },
    text: 'Delete',
  });
  applyHoverStyle(deleteBtn, DELETE_BTN_STYLE, DELETE_BTN_HOVER_STYLE);
  deleteBtn.addEventListener('click', () => onDelete?.(row));

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  actionsCell.appendChild(actions);
  tr.appendChild(actionsCell);

  return tr;
}

/**
 * @param {{
 *   semesters: SemesterRow[],
 *   onAddSemester?: () => void,
 *   onAddSemesterSubmit?: (row: SemesterRow) => void,
 *   onEdit?: (row: SemesterRow) => void,
 *   onDelete?: (row: SemesterRow) => void,
 * }} props
 * @returns {HTMLElement} <section class="semesters-panel">
 */
export function createSemestersPanel({ semesters = [], onAddSemester, onAddSemesterSubmit, onEdit, onDelete } = {}) {
  // Phase 3.5.3B-2 — this panel's own local, in-memory list of
  // semesters: the "local component state" the Add Semester dialog's
  // submit appends to. Seeded once from the `semesters` prop (still
  // getPlaceholderSemesters() in AdminAcademicPage.js); from here on
  // this array, not the prop, is what the table actually renders.
  // Lives only as long as this panel does — no database, no
  // services, no localStorage/sessionStorage.
  let currentSemesters = [...semesters];

  // Placeholder ids are small hand-typed integers (1-4); continuing
  // that sequence for locally-added rows keeps new ids simple and
  // collision-free without reaching for a real backend.
  let nextRowId = currentSemesters.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;

  const panel = createElement('section', {
    classNames: ['semesters-panel'],
    attrs: { 'aria-label': 'Semester Management', style: PANEL_STYLE },
  });

  // ── Panel header: title + "Add Semester" button ──
  const header = createElement('div', { classNames: ['semesters-panel-header'], attrs: { style: HEADER_STYLE } });
  header.appendChild(createElement('h2', { attrs: { style: HEADER_TITLE_STYLE }, text: 'Semester Management' }));

  const addBtn = createElement('button', {
    classNames: ['semesters-add-btn'],
    attrs: { type: 'button' },
  });
  addBtn.appendChild(createElement('span', { attrs: { style: ADD_BTN_ICON_STYLE, 'aria-hidden': 'true' }, text: '+' }));
  addBtn.appendChild(createElement('span', { text: 'Add Semester' }));
  applyHoverStyle(addBtn, ADD_BTN_BASE_STYLE, ADD_BTN_HOVER_STYLE);
  // Click handler wired up further down, once handleAddSemesterSubmit()
  // (Phase 3.5.3B-2) exists to pass in as the dialog's onSubmit.

  header.appendChild(addBtn);
  panel.appendChild(header);

  // ── Table (scrolls horizontally on narrow viewports) ──
  const tableWrap = createElement('div', { classNames: ['semesters-table-wrap'], attrs: { style: TABLE_WRAP_STYLE } });
  const table = createElement('table', { classNames: ['semesters-table'], attrs: { style: TABLE_STYLE } });

  const thead = createElement('thead');
  const headRow = createElement('tr');
  ['Semester', 'Type', 'Academic Year', 'Status', 'Actions'].forEach((label) => {
    headRow.appendChild(createElement('th', { attrs: { scope: 'col', style: TH_STYLE }, text: label }));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = createElement('tbody');

  /**
   * (Re)draws every row in `tbody` from `currentSemesters` — the
   * "refresh" a local add needs (Phase 3.5.3B-2). Clears and rebuilds
   * from scratch, rather than appending just the new row, so the
   * empty-state row and the last-row border (isLastRow) both stay
   * correct no matter how the list changed.
   */
  function renderRows() {
    removeChildren(tbody);

    if (currentSemesters.length === 0) {
      const emptyRow = createElement('tr');
      const emptyCell = createElement('td', {
        classNames: ['semesters-empty'],
        attrs: { colspan: '5', style: EMPTY_CELL_STYLE },
        text: 'No semesters yet.',
      });
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    currentSemesters.forEach((row, index) => {
      tbody.appendChild(createSemesterRow(row, { onEdit: handleEditClick, onDelete: handleDeleteClick }, index === currentSemesters.length - 1));
    });
  }

  renderRows();

  /**
   * Handles the Add Semester dialog's submit (Phase 3.5.3B-2). The
   * dialog has already closed itself and hands back the four fields'
   * raw, unvalidated values; this turns them into a full row — id
   * included — appends it to `currentSemesters`, and re-renders the
   * table so it's visible immediately. onAddSemesterSubmit is still
   * only the page's logging hook: no database, no services.
   */
  function handleAddSemesterSubmit(values) {
    const newRow = { id: nextRowId, ...values };
    nextRowId += 1;
    currentSemesters = [...currentSemesters, newRow];
    renderRows();
    onAddSemesterSubmit?.(newRow);
  }

  /**
   * Handles the Edit Semester dialog's "Save Changes" submit (Phase
   * 3.5.3B-3). The dialog has already closed itself and hands back
   * the edited row — the original row's id (and any other property it
   * carried) plus the four fields' current, still-unvalidated values.
   * This finds the matching row in `currentSemesters` by id, replaces
   * it in place, and re-renders `tbody` via renderRows() so the change
   * is visible immediately. Still local component state only: no
   * database, no services, no localStorage/sessionStorage, no
   * validation.
   */
  function handleEditSubmit(updatedRow) {
    currentSemesters = currentSemesters.map((row) => (row.id === updatedRow.id ? updatedRow : row));
    renderRows();
  }

  /**
   * Handles a semester row's "Edit" button click (Phase 3.5.3B-3).
   * Still fires the page's own onEdit callback first, exactly as
   * before (e.g. for logging), then opens
   * components/dashboard/EditSemesterDialog.js pre-filled with that
   * row's current values, wired to handleEditSubmit() as its onSubmit.
   * Passed to createSemesterRow() in place of the raw onEdit prop (see
   * renderRows() above) so every row's Edit button goes through here.
   */
  function handleEditClick(row) {
    onEdit?.(row);
    panel.appendChild(createEditSemesterDialog({ semester: row, onSubmit: handleEditSubmit }));
  }

  /**
   * Handles the Delete confirmation dialog's "Delete" button (Phase
   * 3.5.3B-4). The dialog has already closed itself by this point and
   * hands back nothing — it doesn't need to, since `row` is already
   * captured in the closure created for this specific row by
   * handleDeleteClick() below. Removes the matching row from
   * `currentSemesters` by id and re-renders `tbody` via renderRows()
   * so it disappears immediately. Still local component state only:
   * no database, no services, no localStorage/sessionStorage.
   */
  function handleDeleteConfirm(row) {
    currentSemesters = currentSemesters.filter((current) => current.id !== row.id);
    renderRows();
  }

  /**
   * Handles a semester row's "Delete" button click (Phase 3.5.3B-4).
   * Still fires the page's own onDelete callback first, exactly as
   * before (e.g. for logging), then opens
   * components/dashboard/DeleteConfirmationDialog.js — titled "Delete
   * Semester", with this row's name interpolated into the message —
   * wired to handleDeleteConfirm() as its onConfirm. Passed to
   * createSemesterRow() in place of the raw onDelete prop (see
   * renderRows() above) so every row's Delete button goes through
   * here. Cancel/backdrop/Escape on the dialog just close it: nothing
   * is removed unless "Delete" is confirmed.
   */
  function handleDeleteClick(row) {
    onDelete?.(row);
    panel.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Semester',
      itemName: row.semester,
      onConfirm: () => handleDeleteConfirm(row),
    }));
  }

  addBtn.addEventListener('click', () => {
    onAddSemester?.();
    panel.appendChild(createAddSemesterDialog({ onSubmit: handleAddSemesterSubmit }));
  });

  table.appendChild(tbody);
  tableWrap.appendChild(table);
  panel.appendChild(tableWrap);

  return panel;
}

export default createSemestersPanel;

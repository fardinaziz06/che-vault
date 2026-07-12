/**
 * components/dashboard/SubjectsPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Subjects" management panel for the Academic Manager page
 * (Phase 3.5.4A — Subject Management UI). UI only: a table of
 * subjects with placeholder Edit/Delete actions and an "Add Subject"
 * button. No data fetching, no CRUD, no validation, no forms — those
 * are explicitly out of scope for this phase. See
 * pages/admin/AdminAcademicPage.js, the controller that renders this
 * and owns the (placeholder) data + click callbacks.
 *
 * Follows the same convention as AcademicYearsPanel.js /
 * SemestersPanel.js: a factory function returning a plain
 * HTMLElement, content-agnostic (data + callbacks come in as props),
 * no services/*.service.js imports — services/academic.service.js
 * already has real createSubject/updateSubject/deleteSubject calls,
 * but wiring them up is explicitly left to a future milestone.
 *
 * Styling: inline, per the Phase 3.5.4A spec ("inline styling is
 * acceptable for this milestone") — rather than adding new rules to
 * styles/pages/admin.css, so this milestone only touches the two
 * files it needs to. Every value below is copied 1:1 from the same
 * `.academic-years-*` rules in admin.css that SemestersPanel.js
 * already carried over, so this panel stays visually identical to
 * both existing panels. States that plain CSS gets for free via
 * `:hover` and `tbody tr:last-child` are reproduced with small JS
 * listeners instead (see applyHoverStyle() and the isLastRow param
 * below). A future milestone can promote these to real `.subjects-*`
 * classes in the stylesheet if wanted — class names are already in
 * place on every element for that.
 *
 * Six columns here vs. Semesters' five: Code, Subject Name, Semester,
 * Credits, Type, Actions. The milestone spec has no Status column, so
 * — unlike SemestersPanel — there's no status-badge variant map.
 *
 * Phase 3.5.4B-1 (Add Subject Dialog — UI Only): the "+ Add Subject"
 * button still fires the existing onAddSubject callback, and now also
 * opens the new components/dashboard/AddSubjectDialog.js — the
 * Subjects equivalent of components/dashboard/AddSemesterDialog.js at
 * that same UI-only stage (Phase 3.5.3B-1). The only change here is
 * one more placeholder callback, onAddSubjectSubmit, for the dialog's
 * own "Add Subject" button — which, like every other placeholder
 * action on this page, just logs; nothing is saved, and this panel
 * still has no local state of its own (that's future-milestone work,
 * same as it was for Semesters between Phase 3.5.3B-1 and 3.5.3B-2).
 *
 * Phase 3.5.4B-2 (Add Subject Logic): the dialog's "Add Subject"
 * submit no longer just logs and does nothing — this panel now keeps
 * its own local, in-memory copy of the subject list (seeded from the
 * `subjects` prop) and really appends to it. When the dialog submits
 * (handleAddSubjectSubmit(), wired up as its onSubmit), this panel
 * stamps the submitted values with a locally-generated id, appends
 * the resulting row to that local list, and re-renders `tbody` via
 * renderRows() so the new row shows up immediately — the dialog has
 * already closed itself by this point. Still local component state
 * only: no database, no services, no localStorage/sessionStorage, no
 * validation, and Edit/Delete are still the same no-op callbacks as
 * before.
 *
 * Phase 3.5.4B-3 (Edit Subject): the per-row "Edit" button is no
 * longer a no-op either. Clicking it still fires the page's onEdit
 * callback first, same as before (e.g. for logging), and now also
 * opens the new components/dashboard/EditSubjectDialog.js — a
 * sibling of AddSubjectDialog.js reusing the same styling, pre-filled
 * with that row's current values, titled "Edit Subject" with a "Save
 * Changes" submit in place of "Add Subject". When that dialog submits
 * (handleEditSubmit(), wired up as its onSubmit), this panel finds the
 * matching row in `currentSubjects` by id, replaces it in place, and
 * re-renders `tbody` via renderRows() so the change is visible
 * immediately — the dialog has already closed itself by this point.
 * Still local component state only: no database, no services, no
 * localStorage/sessionStorage, no validation. Delete is still the
 * same no-op callback as before.
 *
 * Phase 3.5.4B-4 (Delete Subject): the per-row "Delete" button is no
 * longer a no-op either. Clicking it still fires the page's onDelete
 * callback first, same as before (e.g. for logging), and now also
 * opens the existing components/dashboard/DeleteConfirmationDialog.js
 * — the same content-agnostic confirmation dialog Semesters already
 * reuses (title "Delete Subject", this row's code and name
 * interpolated into the message as "<code> - <name>", a red "Delete"
 * in place of Add/Edit's teal submit), reusing the same
 * overlay/backdrop/Escape chrome as AddSubjectDialog.js /
 * EditSubjectDialog.js. "Cancel", the backdrop, and Escape all close
 * it without changing anything. Confirming (handleDeleteConfirm(),
 * wired up as its onConfirm) removes the row from `currentSubjects`
 * by id and re-renders `tbody` via renderRows() so it disappears
 * immediately — the dialog has already closed itself by this point.
 * Still local component state only: no database, no services, no
 * localStorage/sessionStorage, no validation.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createAddSubjectDialog } from './AddSubjectDialog.js';
import { createEditSubjectDialog } from './EditSubjectDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';

/**
 * @typedef {Object} SubjectRow
 * @property {string|number} id       - Stable row id (placeholder-only for now)
 * @property {string}        code     - e.g. 'CHE101'
 * @property {string}        name     - e.g. 'Engineering Chemistry'
 * @property {string}        semester - e.g. 'Semester 1'
 * @property {number}        credits  - e.g. 3.00
 * @property {string}        type     - e.g. 'Theory' | 'Sessional'
 * @property {string}        [status] - e.g. 'Active' | 'Inactive' — only set once a row has
 *                                       gone through the Add or Edit Subject dialog; the
 *                                       original placeholder rows carry `type`, not this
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
// 720 not 600: one more column than Semesters (6 vs 5), same +120px/column
// step as Semesters (600) vs Academic Years (480).
const TABLE_STYLE = 'width:100%;border-collapse:collapse;min-width:720px;';

const TH_STYLE = 'text-align:left;padding:12px 14px;border-bottom:1px solid var(--border);'
  + 'font-family:var(--ff-mono);font-size:11px;letter-spacing:0.06em;text-transform:uppercase;'
  + 'color:var(--text3);font-weight:500;white-space:nowrap;';

const TD_BASE_STYLE = 'text-align:left;padding:12px 14px;font-size:14px;';
const TD_BORDER = 'border-bottom:1px solid var(--border);';
const TD_BORDER_LAST_ROW = 'border-bottom:none;'; // mirrors `tbody tr:last-child td`

const CELL_CODE_STYLE = 'font-family:var(--ff-mono);color:var(--text);font-weight:500;';
const CELL_NAME_TEXT_STYLE = 'color:var(--text);font-weight:500;';
const CELL_SEMESTER_STYLE = 'color:var(--text2);';
const CELL_CREDITS_STYLE = 'font-family:var(--ff-mono);color:var(--text2);';
const CELL_TYPE_STYLE = 'font-family:var(--ff-mono);color:var(--text2);';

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
 * Builds a single <tr> for one subject row.
 *
 * @param {SubjectRow} row
 * @param {{ onEdit?: (row: SubjectRow) => void, onDelete?: (row: SubjectRow) => void }} handlers
 * @param {boolean} isLastRow - true for the table's final row, so its cells skip the border-bottom
 * @returns {HTMLTableRowElement}
 */
function createSubjectRow(row, { onEdit, onDelete } = {}, isLastRow = false) {
  const border = isLastRow ? TD_BORDER_LAST_ROW : TD_BORDER;

  const tr = createElement('tr', { classNames: ['subjects-row'] });
  tr.addEventListener('mouseenter', () => { tr.style.background = 'var(--bg3)'; });
  tr.addEventListener('mouseleave', () => { tr.style.background = ''; });

  const codeCell = createElement('td', {
    classNames: ['subjects-cell-code'],
    attrs: { style: TD_BASE_STYLE + border + CELL_CODE_STYLE },
    text: row.code,
  });
  tr.appendChild(codeCell);

  const nameCell = createElement('td', {
    classNames: ['subjects-cell-name'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  nameCell.appendChild(createElement('span', { attrs: { style: CELL_NAME_TEXT_STYLE }, text: row.name }));
  tr.appendChild(nameCell);

  const semesterCell = createElement('td', {
    classNames: ['subjects-cell-semester'],
    attrs: { style: TD_BASE_STYLE + border + CELL_SEMESTER_STYLE },
    text: row.semester,
  });
  tr.appendChild(semesterCell);

  const creditsCell = createElement('td', {
    classNames: ['subjects-cell-credits'],
    attrs: { style: TD_BASE_STYLE + border + CELL_CREDITS_STYLE },
    text: Number(row.credits).toFixed(2),
  });
  tr.appendChild(creditsCell);

  const typeCell = createElement('td', {
    classNames: ['subjects-cell-type'],
    attrs: { style: TD_BASE_STYLE + border + CELL_TYPE_STYLE },
    text: row.type,
  });
  tr.appendChild(typeCell);

  const actionsCell = createElement('td', {
    classNames: ['subjects-cell-actions'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  const actions = createElement('div', { classNames: ['subjects-actions'], attrs: { style: ACTIONS_WRAP_STYLE } });

  const editBtn = createElement('button', {
    classNames: ['subjects-action-btn', 'subjects-action-btn--edit'],
    attrs: { type: 'button', 'aria-label': `Edit ${row.code}` },
    text: 'Edit',
  });
  applyHoverStyle(editBtn, EDIT_BTN_STYLE, EDIT_BTN_HOVER_STYLE);
  editBtn.addEventListener('click', () => onEdit?.(row));

  const deleteBtn = createElement('button', {
    classNames: ['subjects-action-btn', 'subjects-action-btn--delete'],
    attrs: { type: 'button', 'aria-label': `Delete ${row.code}` },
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
 *   subjects: SubjectRow[],
 *   onAddSubject?: () => void,
 *   onAddSubjectSubmit?: (row: SubjectRow) => void,
 *   onEdit?: (row: SubjectRow) => void,
 *   onDelete?: (row: SubjectRow) => void,
 * }} props
 * @returns {HTMLElement} <section class="subjects-panel">
 */
export function createSubjectsPanel({ subjects = [], onAddSubject, onAddSubjectSubmit, onEdit, onDelete } = {}) {
  // Phase 3.5.4B-2 — this panel's own local, in-memory list of
  // subjects: the "local component state" the Add Subject dialog's
  // submit appends to. Seeded once from the `subjects` prop (still
  // getPlaceholderSubjects() in AdminAcademicPage.js); from here on
  // this array, not the prop, is what the table actually renders.
  // Lives only as long as this panel does — no database, no
  // services, no localStorage/sessionStorage.
  let currentSubjects = [...subjects];

  // Placeholder ids are small hand-typed integers (1-4); continuing
  // that sequence for locally-added rows keeps new ids simple and
  // collision-free without reaching for a real backend.
  let nextRowId = currentSubjects.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;

  const panel = createElement('section', {
    classNames: ['subjects-panel'],
    attrs: { 'aria-label': 'Subject Management', style: PANEL_STYLE },
  });

  // ── Panel header: title + "Add Subject" button ──
  const header = createElement('div', { classNames: ['subjects-panel-header'], attrs: { style: HEADER_STYLE } });
  header.appendChild(createElement('h2', { attrs: { style: HEADER_TITLE_STYLE }, text: 'Subject Management' }));

  const addBtn = createElement('button', {
    classNames: ['subjects-add-btn'],
    attrs: { type: 'button' },
  });
  addBtn.appendChild(createElement('span', { attrs: { style: ADD_BTN_ICON_STYLE, 'aria-hidden': 'true' }, text: '+' }));
  addBtn.appendChild(createElement('span', { text: 'Add Subject' }));
  applyHoverStyle(addBtn, ADD_BTN_BASE_STYLE, ADD_BTN_HOVER_STYLE);
  // Click handler wired up further down, once handleAddSubjectSubmit()
  // (Phase 3.5.4B-2) exists to pass in as the dialog's onSubmit.

  header.appendChild(addBtn);
  panel.appendChild(header);

  // ── Table (scrolls horizontally on narrow viewports) ──
  const tableWrap = createElement('div', { classNames: ['subjects-table-wrap'], attrs: { style: TABLE_WRAP_STYLE } });
  const table = createElement('table', { classNames: ['subjects-table'], attrs: { style: TABLE_STYLE } });

  const thead = createElement('thead');
  const headRow = createElement('tr');
  ['Code', 'Subject Name', 'Semester', 'Credits', 'Type', 'Actions'].forEach((label) => {
    headRow.appendChild(createElement('th', { attrs: { scope: 'col', style: TH_STYLE }, text: label }));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = createElement('tbody');

  /**
   * (Re)draws every row in `tbody` from `currentSubjects` — the
   * "refresh" a local add needs (Phase 3.5.4B-2). Clears and rebuilds
   * from scratch, rather than appending just the new row, so the
   * empty-state row and the last-row border (isLastRow) both stay
   * correct no matter how the list changed.
   */
  function renderRows() {
    removeChildren(tbody);

    if (currentSubjects.length === 0) {
      const emptyRow = createElement('tr');
      const emptyCell = createElement('td', {
        classNames: ['subjects-empty'],
        attrs: { colspan: '6', style: EMPTY_CELL_STYLE },
        text: 'No subjects yet.',
      });
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    currentSubjects.forEach((row, index) => {
      tbody.appendChild(createSubjectRow(row, { onEdit: handleEditClick, onDelete: handleDeleteClick }, index === currentSubjects.length - 1));
    });
  }

  renderRows();

  /**
   * Handles the Add Subject dialog's submit (Phase 3.5.4B-2). The
   * dialog has already closed itself and hands back the five fields'
   * raw, unvalidated values; this turns them into a full row — id
   * included — appends it to `currentSubjects`, and re-renders the
   * table so it's visible immediately. onAddSubjectSubmit is still
   * only the page's logging hook: no database, no services.
   */
  function handleAddSubjectSubmit(values) {
    const newRow = { id: nextRowId, ...values };
    nextRowId += 1;
    currentSubjects = [...currentSubjects, newRow];
    renderRows();
    onAddSubjectSubmit?.(newRow);
  }

  /**
   * Handles the Edit Subject dialog's "Save Changes" submit (Phase
   * 3.5.4B-3). The dialog has already closed itself and hands back the
   * edited row — the original row's id (and any other property it
   * carried, e.g. `type`) plus the five fields' current values. This
   * finds the matching row in `currentSubjects` by id, replaces it in
   * place, and re-renders `tbody` via renderRows() so the change is
   * visible immediately. Still local component state only: no
   * database, no services, no localStorage/sessionStorage, no
   * validation.
   */
  function handleEditSubmit(updatedRow) {
    currentSubjects = currentSubjects.map((row) => (row.id === updatedRow.id ? updatedRow : row));
    renderRows();
  }

  /**
   * Handles a subject row's "Edit" button click (Phase 3.5.4B-3).
   * Still fires the page's own onEdit callback first, exactly as
   * before (e.g. for logging), then opens
   * components/dashboard/EditSubjectDialog.js pre-filled with that
   * row's current values, wired to handleEditSubmit() as its onSubmit.
   * Passed to createSubjectRow() in place of the raw onEdit prop (see
   * renderRows() above) so every row's Edit button goes through here.
   */
  function handleEditClick(row) {
    onEdit?.(row);
    panel.appendChild(createEditSubjectDialog({ subject: row, onSubmit: handleEditSubmit }));
  }

  /**
   * Handles the Delete confirmation dialog's "Delete" button (Phase
   * 3.5.4B-4). The dialog has already closed itself by this point and
   * hands back nothing — it doesn't need to, since `row` is already
   * captured in the closure created for this specific row by
   * handleDeleteClick() below. Removes the matching row from
   * `currentSubjects` by id and re-renders `tbody` via renderRows() so
   * it disappears immediately. Still local component state only: no
   * database, no services, no localStorage/sessionStorage.
   */
  function handleDeleteConfirm(row) {
    currentSubjects = currentSubjects.filter((current) => current.id !== row.id);
    renderRows();
  }

  /**
   * Handles a subject row's "Delete" button click (Phase 3.5.4B-4).
   * Still fires the page's own onDelete callback first, exactly as
   * before (e.g. for logging), then opens the existing
   * components/dashboard/DeleteConfirmationDialog.js — titled "Delete
   * Subject", with this row's code and name interpolated into the
   * message as "<code> - <name>" — wired to handleDeleteConfirm() as
   * its onConfirm. Passed to createSubjectRow() in place of the raw
   * onDelete prop (see renderRows() above) so every row's Delete
   * button goes through here. Cancel/backdrop/Escape on the dialog
   * just close it: nothing is removed unless "Delete" is confirmed.
   */
  function handleDeleteClick(row) {
    onDelete?.(row);
    panel.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Subject',
      itemName: `${row.code} - ${row.name}`,
      onConfirm: () => handleDeleteConfirm(row),
    }));
  }

  addBtn.addEventListener('click', () => {
    onAddSubject?.();
    panel.appendChild(createAddSubjectDialog({ onSubmit: handleAddSubjectSubmit }));
  });

  table.appendChild(tbody);
  tableWrap.appendChild(table);
  panel.appendChild(tableWrap);

  return panel;
}

export default createSubjectsPanel;

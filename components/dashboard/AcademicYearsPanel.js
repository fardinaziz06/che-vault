/**
 * components/dashboard/AcademicYearsPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Academic Years" management panel for the Academic Manager page
 * (Phase 3.5.2A — Academic Years UI). Originally UI only: a table of
 * academic years with placeholder Edit/Delete actions and an "Add
 * Academic Year" button, wired to no-op callbacks. See
 * pages/admin/AdminAcademicPage.js, the controller that renders this
 * and owns the (placeholder) data + click callbacks.
 *
 * Stabilization Pass (Academic Years CRUD fix): Create/Edit/Delete
 * were still no-ops after SemestersPanel.js and SubjectsPanel.js had
 * already grown real, local-state CRUD of their own (Phase
 * 3.5.3B-1..4 and 3.5.4B-1..4) — this panel simply never got carried
 * along to that same stage. It now follows the exact same shape as
 * those two: a local, in-memory copy of the year list (`currentYears`,
 * seeded from the `years` prop) that Add/Edit/Delete actually mutate,
 * two new sibling dialogs — components/dashboard/AddAcademicYearDialog.js
 * and components/dashboard/EditAcademicYearDialog.js — plus the
 * existing, content-agnostic components/dashboard/DeleteConfirmationDialog.js
 * (already written with Academic Years named as a future caller), and
 * a renderRows() that redraws `tbody` after every mutation. Still
 * local component state only: no database, no services/*.service.js
 * calls, no localStorage/sessionStorage, no validation — identical
 * scope to the Semesters/Subjects panels this mirrors.
 *
 * Follows the same convention as StatCard.js / PlaceholderPanel.js:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (data + callbacks come in as props), no services/*.service.js
 * imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createAddAcademicYearDialog } from './AddAcademicYearDialog.js';
import { createEditAcademicYearDialog } from './EditAcademicYearDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';

/**
 * @typedef {Object} AcademicYearRow
 * @property {string|number} id        - Stable row id (placeholder-only for now)
 * @property {string}        year      - e.g. '1st Year'
 * @property {string}        status    - e.g. 'Active' | 'Inactive'
 * @property {number|string} semesters - Total semester count for this year — a
 *                                        number for the original placeholder rows,
 *                                        or the raw string a row carries once it's
 *                                        gone through the Add/Edit Academic Year
 *                                        dialog (no validation/coercion, same as
 *                                        Subjects' `credits`)
 */

/**
 * Builds a single <tr> for one academic year row.
 *
 * @param {AcademicYearRow} row
 * @param {{ onEdit?: (row: AcademicYearRow) => void, onDelete?: (row: AcademicYearRow) => void }} handlers
 * @returns {HTMLTableRowElement}
 */
function createAcademicYearRow(row, { onEdit, onDelete } = {}) {
  const tr = createElement('tr', { classNames: ['academic-years-row'] });

  const yearCell = createElement('td', { classNames: ['academic-years-cell-year'] });
  yearCell.appendChild(createElement('span', { text: row.year }));
  tr.appendChild(yearCell);

  const statusCell = createElement('td');
  const statusKey = String(row.status).toLowerCase().replace(/\s+/g, '-');
  statusCell.appendChild(createElement('span', {
    classNames: ['academic-status-badge', `academic-status-badge--${statusKey}`],
    text: row.status,
  }));
  tr.appendChild(statusCell);

  const semestersCell = createElement('td', {
    classNames: ['academic-years-cell-semesters'],
    text: String(row.semesters),
  });
  tr.appendChild(semestersCell);

  const actionsCell = createElement('td', { classNames: ['academic-years-cell-actions'] });
  const actions = createElement('div', { classNames: ['academic-years-actions'] });

  const editBtn = createElement('button', {
    classNames: ['academic-action-btn', 'academic-action-btn--edit'],
    attrs: { type: 'button', 'aria-label': `Edit ${row.year}` },
    text: 'Edit',
  });
  editBtn.addEventListener('click', () => onEdit?.(row));

  const deleteBtn = createElement('button', {
    classNames: ['academic-action-btn', 'academic-action-btn--delete'],
    attrs: { type: 'button', 'aria-label': `Delete ${row.year}` },
    text: 'Delete',
  });
  deleteBtn.addEventListener('click', () => onDelete?.(row));

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);
  actionsCell.appendChild(actions);
  tr.appendChild(actionsCell);

  return tr;
}

/**
 * @param {{
 *   years: AcademicYearRow[],
 *   onAddYear?: () => void,
 *   onAddYearSubmit?: (row: AcademicYearRow) => void,
 *   onEdit?: (row: AcademicYearRow) => void,
 *   onDelete?: (row: AcademicYearRow) => void,
 * }} props
 * @returns {HTMLElement} <section class="academic-years-panel">
 */
export function createAcademicYearsPanel({ years = [], onAddYear, onAddYearSubmit, onEdit, onDelete } = {}) {
  // Stabilization Pass — this panel's own local, in-memory list of
  // academic years: the "local component state" the Add/Edit/Delete
  // dialogs actually mutate. Seeded once from the `years` prop (still
  // getPlaceholderAcademicYears() in AdminAcademicPage.js); from here
  // on this array, not the prop, is what the table actually renders.
  // Lives only as long as this panel does — no database, no services,
  // no localStorage/sessionStorage. Same pattern as SemestersPanel.js
  // / SubjectsPanel.js's own `currentSemesters` / `currentSubjects`.
  let currentYears = [...years];

  // Placeholder ids are the small hand-typed year numbers (1-4);
  // continuing that sequence for locally-added rows keeps new ids
  // simple and collision-free without reaching for a real backend —
  // same recipe as SemestersPanel.js / SubjectsPanel.js's own
  // `nextRowId`.
  let nextRowId = currentYears.reduce((max, row) => Math.max(max, Number(row.id) || 0), 0) + 1;

  const panel = createElement('section', {
    classNames: ['academic-years-panel'],
    attrs: { 'aria-label': 'Academic Years' },
  });

  // ── Panel header: title + "Add Academic Year" button ──
  const header = createElement('div', { classNames: ['academic-years-header'] });
  header.appendChild(createElement('h2', { text: 'Academic Years' }));

  const addBtn = createElement('button', {
    classNames: ['academic-add-btn'],
    attrs: { type: 'button' },
  });
  addBtn.appendChild(createElement('span', { classNames: ['academic-add-btn-icon'], attrs: { 'aria-hidden': 'true' }, text: '+' }));
  addBtn.appendChild(createElement('span', { text: 'Add Academic Year' }));
  // Click handler wired up further down, once handleAddYearSubmit()
  // exists to pass in as the dialog's onSubmit.

  header.appendChild(addBtn);
  panel.appendChild(header);

  // ── Table (scrolls horizontally on narrow viewports) ──
  const tableWrap = createElement('div', { classNames: ['academic-years-table-wrap'] });
  const table = createElement('table', { classNames: ['academic-years-table'] });

  const thead = createElement('thead');
  const headRow = createElement('tr');
  ['Academic Year', 'Status', 'Total Semesters', 'Actions'].forEach((label) => {
    headRow.appendChild(createElement('th', { attrs: { scope: 'col' }, text: label }));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = createElement('tbody');

  /**
   * (Re)draws every row in `tbody` from `currentYears` — the
   * "refresh" every mutation (add/edit/delete) needs. Clears and
   * rebuilds from scratch, rather than patching in place, so the
   * empty-state row stays correct no matter how the list changed.
   * `.academic-years-table tbody tr:last-child td` in admin.css
   * already handles the last-row border via real CSS — unlike
   * SemestersPanel.js / SubjectsPanel.js's inline styles, this panel
   * never needs an isLastRow flag to reproduce that by hand.
   */
  function renderRows() {
    removeChildren(tbody);

    if (currentYears.length === 0) {
      const emptyRow = createElement('tr');
      const emptyCell = createElement('td', {
        classNames: ['academic-years-empty'],
        attrs: { colspan: '4' },
        text: 'No academic years yet.',
      });
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    currentYears.forEach((row) => {
      tbody.appendChild(createAcademicYearRow(row, { onEdit: handleEditClick, onDelete: handleDeleteClick }));
    });
  }

  renderRows();

  /**
   * Handles the Add Academic Year dialog's submit. The dialog has
   * already closed itself and hands back the three fields' raw,
   * unvalidated values; this turns them into a full row — id included
   * — appends it to `currentYears`, and re-renders the table so it's
   * visible immediately. onAddYearSubmit is still only the page's
   * logging hook: no database, no services.
   */
  function handleAddYearSubmit(values) {
    const newRow = { id: nextRowId, ...values };
    nextRowId += 1;
    currentYears = [...currentYears, newRow];
    renderRows();
    onAddYearSubmit?.(newRow);
  }

  /**
   * Handles the Edit Academic Year dialog's "Save Changes" submit.
   * The dialog has already closed itself and hands back the edited
   * row — the original row's id (and any other property it carried)
   * plus the three fields' current values. This finds the matching
   * row in `currentYears` by id, replaces it in place, and re-renders
   * `tbody` via renderRows() so the change is visible immediately.
   * Still local component state only: no database, no services, no
   * localStorage/sessionStorage, no validation.
   */
  function handleEditSubmit(updatedRow) {
    currentYears = currentYears.map((row) => (row.id === updatedRow.id ? updatedRow : row));
    renderRows();
  }

  /**
   * Handles an academic year row's "Edit" button click. Still fires
   * the page's own onEdit callback first, exactly as before (e.g. for
   * logging), then opens components/dashboard/EditAcademicYearDialog.js
   * pre-filled with that row's current values, wired to
   * handleEditSubmit() as its onSubmit. Passed to createAcademicYearRow()
   * in place of the raw onEdit prop (see renderRows() above) so every
   * row's Edit button goes through here.
   */
  function handleEditClick(row) {
    onEdit?.(row);
    panel.appendChild(createEditAcademicYearDialog({ academicYear: row, onSubmit: handleEditSubmit }));
  }

  /**
   * Handles the Delete confirmation dialog's "Delete" button. The
   * dialog has already closed itself by this point and hands back
   * nothing — it doesn't need to, since `row` is already captured in
   * the closure created for this specific row by handleDeleteClick()
   * below. Removes the matching row from `currentYears` by id and
   * re-renders `tbody` via renderRows() so it disappears immediately.
   * Still local component state only: no database, no services, no
   * localStorage/sessionStorage.
   */
  function handleDeleteConfirm(row) {
    currentYears = currentYears.filter((current) => current.id !== row.id);
    renderRows();
  }

  /**
   * Handles an academic year row's "Delete" button click. Still fires
   * the page's own onDelete callback first, exactly as before (e.g.
   * for logging), then opens the existing
   * components/dashboard/DeleteConfirmationDialog.js — the same
   * content-agnostic confirmation dialog Semesters/Subjects already
   * reuse (title "Delete Academic Year", this row's year label as the
   * interpolated item name, a red "Delete" in place of Add/Edit's
   * teal submit) — wired to handleDeleteConfirm() as its onConfirm.
   * Passed to createAcademicYearRow() in place of the raw onDelete
   * prop (see renderRows() above) so every row's Delete button goes
   * through here. Cancel/backdrop/Escape on the dialog just close it:
   * nothing is removed unless "Delete" is confirmed.
   */
  function handleDeleteClick(row) {
    onDelete?.(row);
    panel.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Academic Year',
      itemName: row.year,
      onConfirm: () => handleDeleteConfirm(row),
    }));
  }

  addBtn.addEventListener('click', () => {
    onAddYear?.();
    panel.appendChild(createAddAcademicYearDialog({ onSubmit: handleAddYearSubmit }));
  });

  table.appendChild(tbody);
  tableWrap.appendChild(table);
  panel.appendChild(tableWrap);

  return panel;
}

export default createAcademicYearsPanel;

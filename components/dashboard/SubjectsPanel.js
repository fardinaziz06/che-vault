/**
 * components/dashboard/SubjectsPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Subjects" management panel for the Academic Manager page.
 *
 * Milestone 3.3 (§3.3.2 — "wire Subjects to the real
 * academic.service.js, retiring that panel's local-state mock", the
 * architecture plan's own §11 wording): this panel no longer keeps
 * its own local, in-memory copy of the subject list. `subjects` now
 * comes from a real services/academic.service.js#getAllSubjects()
 * call every time this panel is (re)built, and every mutation
 * (Add/Edit/Delete) is a real database write — but this file still
 * imports no services/*.service.js itself, same convention as
 * ResourcesPage.js/ResourceCategoryPage.js: pages/admin/AdminAcademicPage.js,
 * the controller, does every fetch and every write, and simply
 * rebuilds this whole panel with fresh data once a write succeeds
 * (the same "controller re-fetches, replaces the active panel"
 * pattern pages/admin/AdminResourcesPage.js already uses for its own
 * hub/category swap). That's *why* this panel has no local state to
 * reconcile the way it used to: there is nothing to keep in sync
 * with a server it doesn't talk to, because the controller always
 * hands it an up-to-date `subjects` prop after every change.
 *
 * `semesters` is new: the Add/Edit dialogs' Semester field is now a
 * real dependent select (semester UUID, not a display label), and
 * needs the full semester list to populate it — see
 * AddSubjectDialog.js / EditSubjectDialog.js's own headers.
 *
 * `onAddSubjectSubmit` / `onEditSubmit` / `onDeleteConfirm` are now
 * async — each performs a real write and, on success, the controller
 * refreshes this tab; the dialog has already closed itself in every
 * case (unchanged from before this milestone). A failed write now
 * surfaces via a toast (Milestone 3.3.9 —
 * pages/admin/AdminAcademicPage.js's three handlers call
 * ensureAppShellChrome().notify() on failure, the same fix and the
 * same notification channel pages/admin/AdminResourcesPage.js#
 * handleUploadSubmit() got this same milestone, for the same reason:
 * a console-only failure with the dialog already closed left no
 * on-screen sign anything had gone wrong).
 * `onCountResourcesForSubject` is new: resolves the resource count
 * shown in the delete-confirmation warning (architecture plan §10 —
 * deleting a subject cascades to its resources' database rows; see
 * `onDeleteConfirm`'s own doc comment for the storage-cleanup half of
 * that).
 *
 * Table gains a seventh column, Status (Active/Inactive, from the
 * real subjects.is_active) — the previous six-column layout had
 * nowhere to show it even though the Add/Edit dialogs already
 * collected it; see those files' own headers.
 *
 * Follows the same convention as AcademicYearsPanel.js /
 * SemestersPanel.js: a factory function returning a plain
 * HTMLElement, content-agnostic (data + callbacks come in as props).
 *
 * Styling: inline, unchanged from before this milestone — see this
 * file's git history for the original rationale (kept, not
 * re-litigated, since nothing about the visual design changed).
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { getSemesterDisplayLabel } from '../../config/academic.config.js';
import { createAddSubjectDialog } from './AddSubjectDialog.js';
import { createEditSubjectDialog } from './EditSubjectDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';

/**
 * @typedef {Object} SubjectRow
 * @property {string} id           - Real subject UUID
 * @property {string} semester_id  - Real semester UUID (FK)
 * @property {string} [subject_code]
 * @property {string} name
 * @property {number} credits
 * @property {string} course_type  - 'Theory' | 'Sessional'
 * @property {boolean} is_active
 * @property {{ label: string, semester_number: number, academic_years?: { label: string, year_number: number } }} [semesters]
 *           - joined by academic.service.js#getAllSubjects()
 */

// ── Inline style constants — unchanged from before this milestone. ──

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
// 840 not 720: one more column than before (7 vs 6, the new Status
// column), same +120px/column step as every size before it.
const TABLE_STYLE = 'width:100%;border-collapse:collapse;min-width:840px;';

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
const CELL_STATUS_ACTIVE_STYLE = 'color:var(--teal);font-weight:600;';
const CELL_STATUS_INACTIVE_STYLE = 'color:var(--text3);';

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
  const code = row.subject_code || row.code || '—';
  const semesterLabel = row.semesters ? getSemesterDisplayLabel({
    semester_number: row.semesters.semester_number,
    academic_years: row.semesters.academic_years,
  }) : '—';

  const tr = createElement('tr', { classNames: ['subjects-row'] });
  tr.addEventListener('mouseenter', () => { tr.style.background = 'var(--bg3)'; });
  tr.addEventListener('mouseleave', () => { tr.style.background = ''; });

  const codeCell = createElement('td', {
    classNames: ['subjects-cell-code'],
    attrs: { style: TD_BASE_STYLE + border + CELL_CODE_STYLE },
    text: code,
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
    text: semesterLabel,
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
    text: row.course_type,
  });
  tr.appendChild(typeCell);

  const statusCell = createElement('td', {
    classNames: ['subjects-cell-status'],
    attrs: { style: TD_BASE_STYLE + border + (row.is_active ? CELL_STATUS_ACTIVE_STYLE : CELL_STATUS_INACTIVE_STYLE) },
    text: row.is_active ? 'Active' : 'Inactive',
  });
  tr.appendChild(statusCell);

  const actionsCell = createElement('td', {
    classNames: ['subjects-cell-actions'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  const actions = createElement('div', { classNames: ['subjects-actions'], attrs: { style: ACTIONS_WRAP_STYLE } });

  const editBtn = createElement('button', {
    classNames: ['subjects-action-btn', 'subjects-action-btn--edit'],
    attrs: { type: 'button', 'aria-label': `Edit ${code}` },
    text: 'Edit',
  });
  applyHoverStyle(editBtn, EDIT_BTN_STYLE, EDIT_BTN_HOVER_STYLE);
  editBtn.addEventListener('click', () => onEdit?.(row));

  const deleteBtn = createElement('button', {
    classNames: ['subjects-action-btn', 'subjects-action-btn--delete'],
    attrs: { type: 'button', 'aria-label': `Delete ${code}` },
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
 *   semesters?: object[],
 *   onAddSubject?: () => void,
 *   onAddSubjectSubmit?: (values: object) => Promise<void>,
 *   onEdit?: (row: SubjectRow) => void,
 *   onEditSubmit?: (updatedRow: object) => Promise<void>,
 *   onDelete?: (row: SubjectRow) => void,
 *   onCountResourcesForSubject?: (row: SubjectRow) => Promise<number>,
 *   onDeleteConfirm?: (row: SubjectRow) => Promise<void>,
 * }} props
 * @returns {HTMLElement} <section class="subjects-panel">
 */
export function createSubjectsPanel({
  subjects = [],
  semesters = [],
  onAddSubject,
  onAddSubjectSubmit,
  onEdit,
  onEditSubmit,
  onDelete,
  onCountResourcesForSubject,
  onDeleteConfirm,
} = {}) {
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

  header.appendChild(addBtn);
  panel.appendChild(header);

  // ── Table (scrolls horizontally on narrow viewports) ──
  const tableWrap = createElement('div', { classNames: ['subjects-table-wrap'], attrs: { style: TABLE_WRAP_STYLE } });
  const table = createElement('table', { classNames: ['subjects-table'], attrs: { style: TABLE_STYLE } });

  const thead = createElement('thead');
  const headRow = createElement('tr');
  ['Code', 'Subject Name', 'Semester', 'Credits', 'Type', 'Status', 'Actions'].forEach((label) => {
    headRow.appendChild(createElement('th', { attrs: { scope: 'col', style: TH_STYLE }, text: label }));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = createElement('tbody');

  function renderRows() {
    removeChildren(tbody);

    if (subjects.length === 0) {
      const emptyRow = createElement('tr');
      const emptyCell = createElement('td', {
        classNames: ['subjects-empty'],
        attrs: { colspan: '7', style: EMPTY_CELL_STYLE },
        text: 'No subjects yet.',
      });
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    subjects.forEach((row, index) => {
      tbody.appendChild(createSubjectRow(row, { onEdit: handleEditClick, onDelete: handleDeleteClick }, index === subjects.length - 1));
    });
  }

  renderRows();

  /** Opens EditSubjectDialog.js pre-filled with `row`'s current values. */
  function handleEditClick(row) {
    onEdit?.(row);
    panel.appendChild(createEditSubjectDialog({ subject: row, semesters, onSubmit: onEditSubmit }));
  }

  /**
   * Opens DeleteConfirmationDialog.js, first resolving how many
   * resources this subject has so the warning is specific ("This
   * subject has 12 resources...") rather than generic — architecture
   * plan §8's explicit recommendation ("show the resource count
   * before deleting, rather than restricting the permission itself").
   * onCountResourcesForSubject failing (e.g. offline) falls back to
   * the dialog's own generic default message rather than blocking the
   * whole delete flow over a failed *count*.
   */
  async function handleDeleteClick(row) {
    onDelete?.(row);

    const code = row.subject_code || row.code || row.name;
    let message;
    try {
      const count = await onCountResourcesForSubject?.(row);
      if (count > 0) {
        message = `This subject has ${count} resource${count === 1 ? '' : 's'}. Deleting it will also delete ${count === 1 ? 'that resource' : 'them'} and their files. Delete "${code} — ${row.name}"?`;
      }
    } catch {
      // Count unavailable — fall through to the dialog's own default message.
    }

    panel.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Subject',
      itemName: `${code} - ${row.name}`,
      message,
      onConfirm: () => onDeleteConfirm?.(row),
    }));
  }

  addBtn.addEventListener('click', () => {
    onAddSubject?.();
    panel.appendChild(createAddSubjectDialog({ semesters, onSubmit: onAddSubjectSubmit }));
  });

  table.appendChild(tbody);
  tableWrap.appendChild(table);
  panel.appendChild(tableWrap);

  return panel;
}

export default createSubjectsPanel;

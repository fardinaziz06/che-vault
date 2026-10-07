/**
 * components/dashboard/BatchesPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Batches" management panel for the Admin Student Manager page
 * (Sprint 2 Phase 3 — pages/admin/AdminStudentsPage.js's "Batches"
 * tab).
 *
 * Structurally a near-twin of components/dashboard/SubjectsPanel.js —
 * the one other panel in this codebase that's real, database-backed
 * CRUD (table + Add/Edit dialogs + a count-aware delete confirmation),
 * as opposed to Admin Resources' create/delete-only flow or Admin
 * Users' read-only one (see AdminStudentsPage.js's own header for
 * why that makes Subjects the mechanical template here). Same
 * convention: a factory function returning a plain HTMLElement,
 * content-agnostic (data + callbacks come in as props), no
 * services/*.service.js import of its own — AdminStudentsPage.js does
 * every fetch and every write, and simply rebuilds this whole panel
 * with fresh data once a write succeeds. Styling is inline, copied
 * 1:1 from SubjectsPanel.js's own recipes.
 *
 * Four columns (Label, Intake Year, Status, Actions) rather than
 * Subjects' seven — batches.label/intake_year/is_active is the whole
 * of what an Add/Edit Batch dialog collects (see AddBatchDialog.js's
 * own header for why display_order isn't a fifth).
 *
 * `onCountStudentsForBatch` mirrors SubjectsPanel.js's
 * onCountResourcesForSubject exactly (same "resolve a live count,
 * fold it into the confirmation message" shape) but the wording it
 * produces is the opposite of that one's: subjects.semester_id is
 * CASCADE, so deleting a subject with resources warns "deleting it
 * will also delete them"; students.batch_id is RESTRICT (013's own
 * schema), so deleting a batch with students is warned as something
 * that flatly *can't happen* yet, not as a cascade — see
 * handleDeleteClick() below and students.service.js#deleteBatch()'s
 * own doc comment for the server-side half of this.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createAddBatchDialog } from './AddBatchDialog.js';
import { createEditBatchDialog } from './EditBatchDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';

/**
 * @typedef {Object} BatchRow
 * @property {string} id
 * @property {string} label
 * @property {number} intake_year
 * @property {boolean} is_active
 */

// ── Inline style constants — copied 1:1 from SubjectsPanel.js. ──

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
// 480: four columns, same +120px/column step SubjectsPanel.js's own
// sizes follow (840 for seven columns, 720 for six, ... 480 for four).
const TABLE_STYLE = 'width:100%;border-collapse:collapse;min-width:480px;';

const TH_STYLE = 'text-align:left;padding:12px 14px;border-bottom:1px solid var(--border);'
  + 'font-family:var(--ff-mono);font-size:11px;letter-spacing:0.06em;text-transform:uppercase;'
  + 'color:var(--text3);font-weight:500;white-space:nowrap;';

const TD_BASE_STYLE = 'text-align:left;padding:12px 14px;font-size:14px;';
const TD_BORDER = 'border-bottom:1px solid var(--border);';
const TD_BORDER_LAST_ROW = 'border-bottom:none;'; // mirrors `tbody tr:last-child td`

const CELL_LABEL_TEXT_STYLE = 'color:var(--text);font-weight:500;';
const CELL_YEAR_STYLE = 'font-family:var(--ff-mono);color:var(--text2);';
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
 * Builds a single <tr> for one batch row.
 *
 * @param {BatchRow} row
 * @param {{ onEdit?: (row: BatchRow) => void, onDelete?: (row: BatchRow) => void }} handlers
 * @param {boolean} isLastRow - true for the table's final row, so its cells skip the border-bottom
 * @returns {HTMLTableRowElement}
 */
function createBatchRow(row, { onEdit, onDelete } = {}, isLastRow = false) {
  const border = isLastRow ? TD_BORDER_LAST_ROW : TD_BORDER;

  const tr = createElement('tr', { classNames: ['batches-row'] });
  tr.addEventListener('mouseenter', () => { tr.style.background = 'var(--bg3)'; });
  tr.addEventListener('mouseleave', () => { tr.style.background = ''; });

  const labelCell = createElement('td', {
    classNames: ['batches-cell-label'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  labelCell.appendChild(createElement('span', { attrs: { style: CELL_LABEL_TEXT_STYLE }, text: row.label }));
  tr.appendChild(labelCell);

  const yearCell = createElement('td', {
    classNames: ['batches-cell-year'],
    attrs: { style: TD_BASE_STYLE + border + CELL_YEAR_STYLE },
    text: String(row.intake_year),
  });
  tr.appendChild(yearCell);

  const statusCell = createElement('td', {
    classNames: ['batches-cell-status'],
    attrs: { style: TD_BASE_STYLE + border + (row.is_active ? CELL_STATUS_ACTIVE_STYLE : CELL_STATUS_INACTIVE_STYLE) },
    text: row.is_active ? 'Active' : 'Inactive',
  });
  tr.appendChild(statusCell);

  const actionsCell = createElement('td', {
    classNames: ['batches-cell-actions'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  const actions = createElement('div', { classNames: ['batches-actions'], attrs: { style: ACTIONS_WRAP_STYLE } });

  const editBtn = createElement('button', {
    classNames: ['batches-action-btn', 'batches-action-btn--edit'],
    attrs: { type: 'button', 'aria-label': `Edit ${row.label}` },
    text: 'Edit',
  });
  applyHoverStyle(editBtn, EDIT_BTN_STYLE, EDIT_BTN_HOVER_STYLE);
  editBtn.addEventListener('click', () => onEdit?.(row));

  const deleteBtn = createElement('button', {
    classNames: ['batches-action-btn', 'batches-action-btn--delete'],
    attrs: { type: 'button', 'aria-label': `Delete ${row.label}` },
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
 *   batches: BatchRow[],
 *   onAddBatch?: () => void,
 *   onAddBatchSubmit?: (values: object) => Promise<void>,
 *   onEdit?: (row: BatchRow) => void,
 *   onEditSubmit?: (updatedRow: object) => Promise<void>,
 *   onDelete?: (row: BatchRow) => void,
 *   onCountStudentsForBatch?: (row: BatchRow) => Promise<number>,
 *   onDeleteConfirm?: (row: BatchRow) => Promise<void>,
 * }} props
 * @returns {HTMLElement} <section class="batches-panel">
 */
export function createBatchesPanel({
  batches = [],
  onAddBatch,
  onAddBatchSubmit,
  onEdit,
  onEditSubmit,
  onDelete,
  onCountStudentsForBatch,
  onDeleteConfirm,
} = {}) {
  const panel = createElement('section', {
    classNames: ['batches-panel'],
    attrs: { 'aria-label': 'Batch Management', style: PANEL_STYLE },
  });

  // ── Panel header: title + "Add Batch" button ──
  const header = createElement('div', { classNames: ['batches-panel-header'], attrs: { style: HEADER_STYLE } });
  header.appendChild(createElement('h2', { attrs: { style: HEADER_TITLE_STYLE }, text: 'Batch Management' }));

  const addBtn = createElement('button', {
    classNames: ['batches-add-btn'],
    attrs: { type: 'button' },
  });
  addBtn.appendChild(createElement('span', { attrs: { style: ADD_BTN_ICON_STYLE, 'aria-hidden': 'true' }, text: '+' }));
  addBtn.appendChild(createElement('span', { text: 'Add Batch' }));
  applyHoverStyle(addBtn, ADD_BTN_BASE_STYLE, ADD_BTN_HOVER_STYLE);

  header.appendChild(addBtn);
  panel.appendChild(header);

  // ── Table (scrolls horizontally on narrow viewports) ──
  const tableWrap = createElement('div', { classNames: ['batches-table-wrap'], attrs: { style: TABLE_WRAP_STYLE } });
  const table = createElement('table', { classNames: ['batches-table'], attrs: { style: TABLE_STYLE } });

  const thead = createElement('thead');
  const headRow = createElement('tr');
  ['Label', 'Intake Year', 'Status', 'Actions'].forEach((label) => {
    headRow.appendChild(createElement('th', { attrs: { scope: 'col', style: TH_STYLE }, text: label }));
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = createElement('tbody');

  function renderRows() {
    removeChildren(tbody);

    if (batches.length === 0) {
      const emptyRow = createElement('tr');
      const emptyCell = createElement('td', {
        classNames: ['batches-empty'],
        attrs: { colspan: '4', style: EMPTY_CELL_STYLE },
        text: 'No batches yet.',
      });
      emptyRow.appendChild(emptyCell);
      tbody.appendChild(emptyRow);
      return;
    }

    batches.forEach((row, index) => {
      tbody.appendChild(createBatchRow(row, { onEdit: handleEditClick, onDelete: handleDeleteClick }, index === batches.length - 1));
    });
  }

  renderRows();

  /** Opens EditBatchDialog.js pre-filled with `row`'s current values. */
  function handleEditClick(row) {
    onEdit?.(row);
    panel.appendChild(createEditBatchDialog({ batch: row, onSubmit: onEditSubmit }));
  }

  /**
   * Opens DeleteConfirmationDialog.js, first resolving how many
   * students this batch has so the warning is specific ("This batch
   * has 12 students...") rather than generic — same reasoning
   * SubjectsPanel.js's own handleDeleteClick() already documents, but
   * the wording here reflects RESTRICT rather than CASCADE (see this
   * file's own header): deleting will *fail*, not cascade, while
   * students remain. onCountStudentsForBatch failing (e.g. offline)
   * falls back to the dialog's own generic default message rather
   * than blocking the whole delete flow over a failed *count*.
   */
  async function handleDeleteClick(row) {
    onDelete?.(row);

    let message;
    try {
      const count = await onCountStudentsForBatch?.(row);
      if (count > 0) {
        message = `This batch has ${count} student${count === 1 ? '' : 's'}. A batch can't be deleted while it still has students — move or delete ${count === 1 ? 'that student' : 'them'} first. Delete "${row.label}" anyway?`;
      }
    } catch {
      // Count unavailable — fall through to the dialog's own default message.
    }

    panel.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Batch',
      itemName: row.label,
      message,
      onConfirm: () => onDeleteConfirm?.(row),
    }));
  }

  addBtn.addEventListener('click', () => {
    onAddBatch?.();
    panel.appendChild(createAddBatchDialog({ onSubmit: onAddBatchSubmit }));
  });

  table.appendChild(tbody);
  tableWrap.appendChild(table);
  panel.appendChild(tableWrap);

  return panel;
}

export default createBatchesPanel;

/**
 * components/dashboard/AcademicYearsPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Academic Years" management panel for the Academic Manager page
 * (Phase 3.5.2A — Academic Years UI). UI only: a table of academic
 * years with placeholder Edit/Delete actions and an "Add Academic
 * Year" button. No data fetching, no CRUD, no validation, no forms —
 * those are explicitly out of scope for this phase. See
 * pages/admin/AdminAcademicPage.js, the controller that renders this
 * and owns the (placeholder) data + click callbacks.
 *
 * Follows the same convention as StatCard.js / PlaceholderPanel.js:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (data + callbacks come in as props), no services/*.service.js
 * imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @typedef {Object} AcademicYearRow
 * @property {string|number} id        - Stable row id (placeholder-only for now)
 * @property {string}        year      - e.g. 'Year 1'
 * @property {string}        status    - e.g. 'Active'
 * @property {number}        semesters - Total semester count for this year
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
 *   onEdit?: (row: AcademicYearRow) => void,
 *   onDelete?: (row: AcademicYearRow) => void,
 * }} props
 * @returns {HTMLElement} <section class="academic-years-panel">
 */
export function createAcademicYearsPanel({ years = [], onAddYear, onEdit, onDelete } = {}) {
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
  addBtn.addEventListener('click', () => onAddYear?.());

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

  if (years.length === 0) {
    const emptyRow = createElement('tr');
    const emptyCell = createElement('td', {
      classNames: ['academic-years-empty'],
      attrs: { colspan: '4' },
      text: 'No academic years yet.',
    });
    emptyRow.appendChild(emptyCell);
    tbody.appendChild(emptyRow);
  } else {
    years.forEach((row) => tbody.appendChild(createAcademicYearRow(row, { onEdit, onDelete })));
  }

  table.appendChild(tbody);
  tableWrap.appendChild(table);
  panel.appendChild(tableWrap);

  return panel;
}

export default createAcademicYearsPanel;

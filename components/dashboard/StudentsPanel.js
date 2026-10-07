/**
 * components/dashboard/StudentsPanel.js
 * ─────────────────────────────────────────────────────────────────
 * "Students" management panel for the Admin Student Manager page
 * (Sprint 2 Phase 3 — pages/admin/AdminStudentsPage.js's "Students"
 * tab, the default one).
 *
 * A hybrid of the two existing shapes this codebase already has for
 * an admin list, applied where each fits:
 *
 *   - CRUD mechanics (table + Add/Edit dialogs + delete confirmation,
 *     self-contained, no services/*.service.js import of its own) —
 *     from components/dashboard/SubjectsPanel.js, the one other real,
 *     database-backed full-CRUD panel in this codebase (see
 *     AdminStudentsPage.js's own header for why that makes it the
 *     mechanical template here, ahead of Admin Resources/Users, which
 *     don't have a complete Create+Edit+Delete cycle to mirror).
 *
 *   - Search field visuals and behaviour — from
 *     pages/admin/AdminUsersPage.js (debounced, client-side, a ×
 *     button to clear). Kept *inside* this panel rather than lifted
 *     to the controller, for a reason AdminUsersPage.js's own version
 *     never had to consider: this panel's data can change out from
 *     under it (an Add/Edit/Delete triggers AdminStudentsPage.js to
 *     rebuild this whole panel with fresh data, same as
 *     SubjectsPanel.js/AdminAcademicPage.js's own "controller
 *     re-fetches, panel just re-renders" pattern). If search/filter
 *     state lived in the controller instead, every successful write
 *     would silently clear whatever the admin had typed. Keeping it
 *     here means a write only resets search/filter at the same
 *     moments AdminAcademicPage.js's tabs *already* reset their own
 *     local state — switching tabs away and back, or a fresh rebuild
 *     — not on every keystroke: typing in the search box or changing
 *     the batch filter only ever touches `renderContent()` below
 *     (rebuilds the table/empty-state slot), never the panel itself,
 *     so the input never loses focus while typing.
 *
 * `students` is the *unfiltered* full list for whichever tab state
 * the controller currently holds (mirrors profiles in
 * AdminUsersPage.js) — this panel does its own search/batch
 * filtering client-side, same "fetch once, filter in memory"
 * rationale AdminUsersPage.js/students.service.js#getStudents()'s own
 * headers already give. `batches` is the *full* batch list (including
 * inactive ones — see AdminStudentsPage.js's own header for why),
 * used both for the batch-filter dropdown here and threaded through
 * to Add/EditStudentDialog.js's own Batch select.
 *
 * Search matches full_name, nickname, OR student_roll — a small,
 * deliberate widening past the public directory's own full_name/
 * nickname-only search (students.service.js#getStudents()'s `search`
 * param): an admin plausibly searches by roll number, a public
 * visitor browsing the directory much less plausibly does.
 *
 * Row's "Student" cell uses components/common/Avatar.js
 * (createAvatar()) — the reusable component Sprint 2 Phase 2 built
 * for exactly this (image-or-initial) — at a smaller size than its
 * students.css default (that one's sized for a directory card's focal
 * point; a table row needs something closer to Admin Users' own
 * 40px-ish row avatar). See styles/pages/admin.css's own "Student
 * Manager" section for the `.avatar` base rules duplicated in here
 * (this panel is Avatar.js's first consumer outside Students — see
 * that component's own header for why duplicating rather than
 * cross-linking styles/pages/students.css is the right call here)
 * and the `.avatar--table` size modifier.
 *
 * Sprint 2 Phase 4 (Student Profile Claiming) added: a small blue
 * "✓ Claimed" indicator next to a claimed row's name (no new table
 * column — see its call site's own comment for why), and a
 * "Remove Claim" action button in the Actions cell, shown only for a
 * claimed row, reusing the exact DeleteConfirmationDialog.js flow
 * "Delete" already uses (see handleRemoveClaimClick()) with its own
 * title/message/confirmLabel. admin.css needed no changes for this —
 * its existing .students-action-btn responsive rule already stacks
 * however many action buttons a row has.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren, debounce } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';
import { createEmptyState } from '../common/EmptyState.js';
import { createAddStudentDialog } from './AddStudentDialog.js';
import { createEditStudentDialog } from './EditStudentDialog.js';
import { createDeleteConfirmationDialog } from './DeleteConfirmationDialog.js';

const SEARCH_DEBOUNCE_MS = 200;

/**
 * @typedef {Object} StudentRow
 * @property {string} id
 * @property {string} batch_id
 * @property {string} full_name
 * @property {string|null} nickname
 * @property {string|null} facebook_url
 * @property {string|null} department
 * @property {string|null} student_roll
 * @property {string|null} avatar_url
 * @property {string|null} bio
 * @property {string|null} batch_label      - flattened in by students.service.js#getStudents()
 * @property {number|null} batch_intake_year
 */

// ── Inline style constants — panel/header/add-button/table recipes
// ── copied 1:1 from SubjectsPanel.js / BatchesPanel.js. ─────────────

const PANEL_STYLE = 'background:var(--surface);border:1px solid var(--border);'
  + 'border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:16px;';

const HEADER_STYLE = 'display:flex;align-items:center;justify-content:space-between;'
  + 'gap:12px;flex-wrap:wrap;';

const HEADER_TITLE_STYLE = 'font-family:var(--ff-display);font-size:17px;font-weight:600;color:var(--text);';

// UI Polish phase (spec §11): the "+ Add Student" / Edit / Delete /
// Remove Claim buttons that used to be styled from constants here
// (ADD_BTN_BASE_STYLE/HOVER, ACTION_BTN_BASE_STYLE, EDIT_BTN_STYLE/
// HOVER, DELETE_BTN_STYLE/HOVER) now use the shared .admin-btn
// classes (styles/pages/admin.css) instead — see this file's own
// button-creation code below for the swap. ADD_BTN_ICON_STYLE stays;
// it styles the "+" glyph span, which the shared classes don't cover.

const ADD_BTN_ICON_STYLE = 'font-family:var(--ff-mono);font-size:15px;line-height:1;';

const TABLE_WRAP_STYLE = 'overflow-x:auto;';
// 700: five columns, but the first (Student) carries an avatar + two
// lines of text, so it isn't given the same ~120px share as the
// plainer columns next to it — same "min-width floor + horizontal
// scroll on narrow viewports" approach as SubjectsPanel.js/
// BatchesPanel.js, just not evenly split across columns this time.
const TABLE_STYLE = 'width:100%;border-collapse:collapse;min-width:700px;';

const TH_STYLE = 'text-align:left;padding:12px 14px;border-bottom:1px solid var(--border);'
  + 'font-family:var(--ff-mono);font-size:11px;letter-spacing:0.06em;text-transform:uppercase;'
  + 'color:var(--text3);font-weight:500;white-space:nowrap;';

const TD_BASE_STYLE = 'text-align:left;padding:12px 14px;font-size:14px;';
const TD_BORDER = 'border-bottom:1px solid var(--border);';
const TD_BORDER_LAST_ROW = 'border-bottom:none;'; // mirrors `tbody tr:last-child td`

const STUDENT_CELL_STYLE = 'display:flex;align-items:center;gap:10px;';
const STUDENT_NAME_STACK_STYLE = 'display:flex;flex-direction:column;gap:2px;min-width:0;';
const STUDENT_NAME_TEXT_STYLE = 'color:var(--text);font-weight:500;';
const STUDENT_NICKNAME_STYLE = 'color:var(--text3);font-size:12.5px;';

// Sprint 2 Phase 4 (Student Profile Claiming) — same --blue "claimed"
// semantic as .student-card-badge--claimed in styles/pages/students.css,
// applied here as a small inline label next to the name instead of a
// pill badge (no new table column — see this section's own comment
// at its call site below).
const STUDENT_CLAIMED_INDICATOR_STYLE = 'display:block;color:var(--blue);'
  + 'font-family:var(--ff-mono);font-size:10.5px;letter-spacing:0.04em;';

const CELL_ROLL_STYLE = 'font-family:var(--ff-mono);color:var(--text2);';
const CELL_BATCH_STYLE = 'color:var(--text2);';
const CELL_DEPARTMENT_STYLE = 'color:var(--text2);';

const ACTIONS_WRAP_STYLE = 'display:flex;align-items:center;gap:8px;';

const TOOLBAR_STYLE = 'display:flex;align-items:center;gap:12px;flex-wrap:wrap;';

// UI Polish phase (spec §11): applyHoverStyle() — this file's JS
// stand-in for :hover, previously used by both the "+ Add Student"
// button and Edit/Delete/Remove Claim — was removed here. Retrofitting
// all of its call sites onto .admin-btn (CSS :hover/:focus-visible)
// above left it with none left in this file, so it's gone rather than
// kept as unused dead code.

/** Batch label shown in the row's Batch cell and the filter dropdown's options — label plus intake year, same composite AddStudentDialog.js's own option formatter uses (minus the "— Inactive" suffix here; the filter's own options add that separately, see below). */
function formatBatchLabel(label, intakeYear) {
  if (!label) return '—';
  return intakeYear ? `${label} (${intakeYear})` : label;
}

/**
 * Builds a single <tr> for one student row.
 * @param {StudentRow} row
 * @param {{
 *   onEdit?: (row: StudentRow) => void,
 *   onDelete?: (row: StudentRow) => void,
 *   onRemoveClaim?: (row: StudentRow) => void,
 * }} handlers `onRemoveClaim` (Sprint 2 Phase 4) fires when this row's
 *   "Remove Claim" button is clicked — only rendered at all when
 *   row.claimed_profile_id is set. See createStudentsPanel()'s own
 *   `onRemoveClaimConfirm` for the actual removal, called by the
 *   confirmation dialog this file opens, not by this handler directly
 *   — same onDelete/onDeleteConfirm split this row already has.
 * @param {boolean} isLastRow
 * @returns {HTMLTableRowElement}
 */
function createStudentRow(row, { onEdit, onDelete, onRemoveClaim } = {}, isLastRow = false) {
  const border = isLastRow ? TD_BORDER_LAST_ROW : TD_BORDER;

  const tr = createElement('tr', { classNames: ['students-row'] });
  tr.addEventListener('mouseenter', () => { tr.style.background = 'var(--bg3)'; });
  tr.addEventListener('mouseleave', () => { tr.style.background = ''; });

  // ── Student: avatar + name (+ nickname, if any) ──
  const studentCell = createElement('td', {
    classNames: ['students-cell-student'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  const studentWrap = createElement('div', { attrs: { style: STUDENT_CELL_STYLE } });
  // FINAL ADMIN MICRO-FIX §12: `row.avatar_url` here is already the
  // fully precedence-resolved value — services/students.service.js#
  // _flattenBatch() (which getStudents() above runs every row
  // through) sets it to the uploaded Storage photo's public URL
  // whenever avatar_path is set, falling back to the legacy avatar_url
  // column, then to nothing (→ createAvatar()'s own initial-letter
  // default) — so no separate resolution belongs here; that would
  // just duplicate services/storage.service.js#getPublicUrl(), which
  // _flattenBatch() already calls. Uploading a photo from this page's
  // own Add/Edit dialogs, or a student replacing their own from
  // Account → Profile, both just change what this same row.avatar_url
  // resolves to — this line doesn't need to know which happened.
  studentWrap.appendChild(createAvatar({ src: row.avatar_url, name: row.full_name, classNames: ['avatar--table'] }));

  const nameStack = createElement('div', { attrs: { style: STUDENT_NAME_STACK_STYLE } });
  nameStack.appendChild(createElement('span', { attrs: { style: STUDENT_NAME_TEXT_STYLE }, text: row.full_name }));
  if (row.nickname) {
    nameStack.appendChild(createElement('span', { attrs: { style: STUDENT_NICKNAME_STYLE }, text: row.nickname }));
  }
  // Sprint 2 Phase 4 — visible next to the name rather than as a new
  // "Claimed" table column, which would mean widening TABLE_STYLE's
  // min-width and the ['Student', 'Roll', 'Batch', 'Department',
  // 'Actions'] header row below for a single boolean-ish fact; the
  // "Remove Claim" action itself still lives in the Actions cell.
  if (row.claimed_profile_id) {
    nameStack.appendChild(createElement('span', { attrs: { style: STUDENT_CLAIMED_INDICATOR_STYLE }, text: '✓ Claimed' }));
  }
  studentWrap.appendChild(nameStack);
  studentCell.appendChild(studentWrap);
  tr.appendChild(studentCell);

  // ── Roll ──
  const rollCell = createElement('td', {
    classNames: ['students-cell-roll'],
    attrs: { style: TD_BASE_STYLE + border + CELL_ROLL_STYLE },
    text: row.student_roll || '—',
  });
  tr.appendChild(rollCell);

  // ── Batch ──
  const batchCell = createElement('td', {
    classNames: ['students-cell-batch'],
    attrs: { style: TD_BASE_STYLE + border + CELL_BATCH_STYLE },
    text: formatBatchLabel(row.batch_label, row.batch_intake_year),
  });
  tr.appendChild(batchCell);

  // ── Department ──
  const departmentCell = createElement('td', {
    classNames: ['students-cell-department'],
    attrs: { style: TD_BASE_STYLE + border + CELL_DEPARTMENT_STYLE },
    text: row.department || '—',
  });
  tr.appendChild(departmentCell);

  // ── Actions ──
  const actionsCell = createElement('td', {
    classNames: ['students-cell-actions'],
    attrs: { style: TD_BASE_STYLE + border },
  });
  const actions = createElement('div', { classNames: ['students-actions', 'admin-action-group'], attrs: { style: ACTIONS_WRAP_STYLE } });

  // UI Polish phase (spec §11): Edit/Delete/Remove Claim below now use
  // the shared .admin-btn classes (styles/pages/admin.css) instead of
  // their own inline EDIT_BTN_STYLE/DELETE_BTN_STYLE +
  // applyHoverStyle() — CSS :hover/:focus-visible on .admin-btn now
  // does what applyHoverStyle()'s mouseenter/mouseleave listeners did
  // by hand. .students-action-btn class kept alongside .admin-btn
  // purely so this row's own narrow-viewport rule further down (the
  // `.students-action-btn { width: 100% }` media query) still applies
  // unchanged — same element, no layout behavior lost.
  const editBtn = createElement('button', {
    classNames: ['students-action-btn', 'admin-btn', 'admin-btn--secondary', 'admin-btn--sm'],
    attrs: { type: 'button', 'aria-label': `Edit ${row.full_name}` },
    text: 'Edit',
  });
  editBtn.addEventListener('click', () => onEdit?.(row));

  const deleteBtn = createElement('button', {
    classNames: ['students-action-btn', 'admin-btn', 'admin-btn--danger', 'admin-btn--sm'],
    attrs: { type: 'button', 'aria-label': `Delete ${row.full_name}` },
    text: 'Delete',
  });
  deleteBtn.addEventListener('click', () => onDelete?.(row));

  actions.appendChild(editBtn);
  actions.appendChild(deleteBtn);

  // Sprint 2 Phase 4 — only rendered for a claimed row.
  //
  // UI Polish phase update: previously reused Delete's own red
  // styling outright ("removing a claim carries the same weight as
  // deleting the row"). The spec for this phase names "Remove Claim"
  // as its own action category, distinct from Delete/Danger, so it
  // now uses .admin-btn--special (amber) instead — still visually
  // adjacent to Delete in weight (same row, same sizing, still a
  // clearly consequential action), just its own color rather than a
  // literal reuse of Delete's. Nothing about *when* this button
  // appears or what onRemoveClaim does changed.
  if (row.claimed_profile_id) {
    const removeClaimBtn = createElement('button', {
      classNames: ['students-action-btn', 'admin-btn', 'admin-btn--special', 'admin-btn--sm'],
      attrs: { type: 'button', 'aria-label': `Remove claim from ${row.full_name}` },
      text: 'Remove Claim',
    });
    removeClaimBtn.addEventListener('click', () => onRemoveClaim?.(row));
    actions.appendChild(removeClaimBtn);
  }

  actionsCell.appendChild(actions);
  tr.appendChild(actionsCell);

  return tr;
}

/**
 * @param {{
 *   students: StudentRow[],
 *   batches?: { id: string, label: string, intake_year: number, is_active?: boolean }[],
 *   onAddStudent?: () => void,
 *   onAddStudentSubmit?: (values: object) => Promise<void>,
 *   onEdit?: (row: StudentRow) => void,
 *   onEditSubmit?: (updatedRow: object) => Promise<void>,
 *   onDelete?: (row: StudentRow) => void,
 *   onDeleteConfirm?: (row: StudentRow) => Promise<void>,
 *   onRemoveClaim?: (row: StudentRow) => void,
 *   onRemoveClaimConfirm?: (row: StudentRow) => Promise<void>,
 * }} props `onRemoveClaim`/`onRemoveClaimConfirm` (Sprint 2 Phase 4)
 *   mirror `onDelete`/`onDeleteConfirm`'s own split exactly — see
 *   handleRemoveClaimClick() below.
 * @returns {HTMLElement} <section class="students-panel">
 */
export function createStudentsPanel({
  students = [],
  batches = [],
  onAddStudent,
  onAddStudentSubmit,
  onEdit,
  onEditSubmit,
  onDelete,
  onDeleteConfirm,
  onRemoveClaim,
  onRemoveClaimConfirm,
} = {}) {
  const panel = createElement('section', {
    classNames: ['students-panel'],
    attrs: { 'aria-label': 'Student Management', style: PANEL_STYLE },
  });

  // ── Panel header: title + "Add Student" button ──
  const header = createElement('div', { classNames: ['students-panel-header'], attrs: { style: HEADER_STYLE } });
  header.appendChild(createElement('h2', { attrs: { style: HEADER_TITLE_STYLE }, text: 'Student Management' }));

  const addBtn = createElement('button', {
    // UI Polish phase (spec §11): students-add-btn kept alongside the
    // new admin-btn classes purely so the existing narrow-viewport
    // rule (.students-add-btn span:last-child{display:none} —
    // collapses to icon-only on mobile) still applies unchanged.
    // Hover is now CSS (.admin-btn--primary:hover), not applyHoverStyle().
    classNames: ['students-add-btn', 'admin-btn', 'admin-btn--primary'],
    attrs: { type: 'button' },
  });
  addBtn.appendChild(createElement('span', { attrs: { style: ADD_BTN_ICON_STYLE, 'aria-hidden': 'true' }, text: '+' }));
  addBtn.appendChild(createElement('span', { text: 'Add Student' }));
  addBtn.addEventListener('click', openAddDialog);

  header.appendChild(addBtn);
  panel.appendChild(header);

  // ── Toolbar: search field + batch filter ──
  // .students-search-* / .students-status duplicate .users-search-*/
  // .users-status's rules (styles/pages/admin.css) rather than reuse
  // those class names directly — same "each feature keeps its own
  // small, self-descriptive copy" reasoning students.css's own header
  // already applies to .empty-state/.sr-only. .students-toolbar/
  // .students-batch-filter are genuinely new — no existing "search
  // plus filter, side by side" recipe to copy from.
  const toolbar = createElement('div', { classNames: ['students-toolbar'], attrs: { style: TOOLBAR_STYLE } });

  const searchField = createElement('div', { classNames: ['students-search-field'] });
  searchField.appendChild(createElement('span', {
    classNames: ['students-search-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: '🔎',
  }));
  const searchInput = createElement('input', {
    classNames: ['students-search-input'],
    attrs: {
      type: 'text',
      placeholder: 'Search by name or roll…',
      'aria-label': 'Search students by name, nickname, or roll',
      autocomplete: 'off',
    },
  });
  const clearSearchBtn = createElement('button', {
    classNames: ['students-search-clear'],
    attrs: { type: 'button', 'aria-label': 'Clear search' },
    text: '×',
  });
  clearSearchBtn.hidden = true;
  searchField.appendChild(searchInput);
  searchField.appendChild(clearSearchBtn);
  toolbar.appendChild(searchField);

  const batchFilterSelect = createElement('select', {
    classNames: ['students-batch-filter'],
    attrs: { 'aria-label': 'Filter students by batch' },
  });
  batchFilterSelect.appendChild(createElement('option', { attrs: { value: '' }, text: 'All batches' }));
  batches.forEach((batch) => {
    const label = `${formatBatchLabel(batch.label, batch.intake_year)}${batch.is_active === false ? ' — Inactive' : ''}`;
    batchFilterSelect.appendChild(createElement('option', { attrs: { value: batch.id }, text: label }));
  });
  toolbar.appendChild(batchFilterSelect);

  panel.appendChild(toolbar);

  const statusEl = createElement('p', { classNames: ['students-status'], attrs: { 'aria-live': 'polite' } });
  panel.appendChild(statusEl);

  const contentSlot = createElement('div', { classNames: ['students-content-slot'] });
  panel.appendChild(contentSlot);

  // ── Search/filter state — local to this panel instance; see this
  // ── file's own header for why it deliberately doesn't live in
  // ── AdminStudentsPage.js. ──
  let searchTerm = '';
  let selectedBatchId = '';

  function getVisibleStudents() {
    const term = searchTerm.trim().toLowerCase();
    return students.filter((row) => {
      if (selectedBatchId && row.batch_id !== selectedBatchId) return false;
      if (!term) return true;
      const haystack = [row.full_name, row.nickname, row.student_roll]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    });
  }

  function clearFilters() {
    searchTerm = '';
    selectedBatchId = '';
    searchInput.value = '';
    clearSearchBtn.hidden = true;
    batchFilterSelect.value = '';
    renderContent();
    searchInput.focus();
  }

  /** Rebuilds only the status line + table-or-empty-state slot from the current search/filter — never the toolbar itself, so the search input is never recreated mid-typing. */
  function renderContent() {
    const visible = getVisibleStudents();

    statusEl.textContent = `Showing ${visible.length} of ${students.length} student${students.length === 1 ? '' : 's'}`;

    removeChildren(contentSlot);

    if (students.length === 0) {
      contentSlot.appendChild(createEmptyState({
        icon: '🎓',
        title: 'No students yet',
        message: 'Add the first student to get this batch\u2019s roster started.',
        actionLabel: 'Add Student',
        onAction: openAddDialog,
      }));
      return;
    }

    if (visible.length === 0) {
      // Reaching this branch requires students.length > 0 (handled
      // above) yet visible.length === 0 — with no filter active,
      // getVisibleStudents() would just return `students` unchanged,
      // so a search term or batch filter must be narrowing it. No
      // separate "filters active?" branch needed for the message.
      contentSlot.appendChild(createEmptyState({
        icon: '🔎',
        title: 'No students match your filters',
        message: 'Try a different name, roll, or batch.',
        actionLabel: 'Clear filters',
        onAction: clearFilters,
      }));
      return;
    }

    const tableWrap = createElement('div', { classNames: ['students-table-wrap'], attrs: { style: TABLE_WRAP_STYLE } });
    const table = createElement('table', { classNames: ['students-table'], attrs: { style: TABLE_STYLE } });

    const thead = createElement('thead');
    const headRow = createElement('tr');
    ['Student', 'Roll', 'Batch', 'Department', 'Actions'].forEach((label) => {
      headRow.appendChild(createElement('th', { attrs: { scope: 'col', style: TH_STYLE }, text: label }));
    });
    thead.appendChild(headRow);
    table.appendChild(thead);

    const tbody = createElement('tbody');
    visible.forEach((row, index) => {
      tbody.appendChild(createStudentRow(row, { onEdit: handleEditClick, onDelete: handleDeleteClick, onRemoveClaim: handleRemoveClaimClick }, index === visible.length - 1));
    });
    table.appendChild(tbody);

    tableWrap.appendChild(table);
    contentSlot.appendChild(tableWrap);
  }

  /** Opens AddStudentDialog.js — shared by the header's "+ Add Student" button and both empty states' own "Add Student" action. */
  function openAddDialog() {
    onAddStudent?.();
    panel.appendChild(createAddStudentDialog({ batches, onSubmit: onAddStudentSubmit }));
  }

  /** Opens EditStudentDialog.js pre-filled with `row`'s current values. */
  function handleEditClick(row) {
    onEdit?.(row);
    panel.appendChild(createEditStudentDialog({ student: row, batches, onSubmit: onEditSubmit }));
  }

  /**
   * Opens DeleteConfirmationDialog.js with its plain default message —
   * unlike BatchesPanel.js's own version, deleting a student has no
   * cascade/restrict wrinkle to warn about (see
   * students.service.js#deleteStudent()'s own doc comment), so there's
   * no count to resolve first.
   */
  function handleDeleteClick(row) {
    onDelete?.(row);
    panel.appendChild(createDeleteConfirmationDialog({
      entityLabel: 'Student',
      itemName: row.full_name,
      onConfirm: () => onDeleteConfirm?.(row),
    }));
  }

  /**
   * Opens DeleteConfirmationDialog.js with a claim-specific title/
   * message/confirmLabel override (Sprint 2 Phase 4) — the same reuse
   * mechanism this dialog's own header already documents for "a
   * future caller", not a new dialog component of its own. Removing a
   * claim isn't literally deleting a row, so the default "Delete
   * Student"/"…cannot be undone" copy above would be wrong here.
   */
  function handleRemoveClaimClick(row) {
    onRemoveClaim?.(row);
    panel.appendChild(createDeleteConfirmationDialog({
      title: 'Remove Claim?',
      message: `Remove the claim on "${row.full_name}"'s profile? Whoever claimed it will need to claim it again if this was a mistake.`,
      confirmLabel: 'Remove Claim',
      onConfirm: () => onRemoveClaimConfirm?.(row),
    }));
  }

  const emitSearchChange = debounce(() => {
    searchTerm = searchInput.value;
    renderContent();
  }, SEARCH_DEBOUNCE_MS);

  searchInput.addEventListener('input', () => {
    clearSearchBtn.hidden = searchInput.value.length === 0;
    emitSearchChange();
  });
  clearSearchBtn.addEventListener('click', () => {
    searchTerm = '';
    searchInput.value = '';
    clearSearchBtn.hidden = true;
    searchInput.focus();
    renderContent();
  });
  batchFilterSelect.addEventListener('change', () => {
    selectedBatchId = batchFilterSelect.value;
    renderContent();
  });

  renderContent();

  return panel;
}

export default createStudentsPanel;

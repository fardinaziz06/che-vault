/**
 * components/dashboard/EditSemesterDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Edit Semester" dialog (Phase 3.5.3B-3 — Edit Semester). Opened by
 * components/dashboard/SemestersPanel.js when a row's "Edit" button
 * is clicked.
 *
 * A sibling of components/dashboard/AddSemesterDialog.js: same four
 * fields (Semester Name, Type, Academic Year, Status), same overlay /
 * dialog chrome, and the same Cancel + backdrop-click + Escape-to-
 * close behaviour, with styling copied 1:1 from that file (see
 * AddSemesterDialog.js's own header for why it's inline rather than
 * living in styles/pages/admin.css). Three differences from that
 * dialog: the title reads "Edit Semester" (not "Add Semester"), the
 * submit button reads "Save Changes" (not "Add Semester"), and every
 * field is pre-filled from the `semester` row passed in, instead of
 * starting blank.
 *
 * Still local-state-only, same spirit as AddSemesterDialog.js: no
 * data fetching, no CRUD, no validation, no database writes. "Cancel",
 * the backdrop, and Escape all close the dialog without calling
 * `onSubmit`. "Save Changes" reads the four fields' current
 * (unvalidated) values, closes the dialog the same way, and calls
 * `onSubmit` with the edited row — the original row's `id` (and any
 * other properties it carried) plus the four fields' current values —
 * so the caller can find and replace the right row. This file only
 * knows about its own four fields and the row it was given to
 * pre-fill them from; turning that payload into an update to the
 * semester list is components/dashboard/SemestersPanel.js's job, not
 * this dialog's.
 *
 * Follows the same convention as AddSemesterDialog.js / SemestersPanel.js:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (data + callbacks come in as props), no services/*.service.js
 * imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — copied 1:1 from AddSemesterDialog.js so
// ── this dialog is visually identical to it (see that file's header
// ── for why styling here is inline rather than in admin.css). ──────

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:20px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);'; // shadow copied from .admin-profile-menu

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';

const FIELDS_WRAP_STYLE = 'display:flex;flex-direction:column;gap:16px;';
const FIELD_STYLE = 'display:flex;flex-direction:column;gap:6px;';
const LABEL_STYLE = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);';

const CONTROL_BASE_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text);'
  + 'background:var(--bg3);border:1px solid var(--border2);border-radius:8px;'
  + 'padding:10px 12px;width:100%;';
const INPUT_STYLE = CONTROL_BASE_STYLE;
const INPUT_FOCUS_STYLE = `${CONTROL_BASE_STYLE}border-color:var(--teal);`;
const SELECT_STYLE = `${CONTROL_BASE_STYLE}cursor:pointer;`;
const SELECT_FOCUS_STYLE = `${SELECT_STYLE}border-color:var(--teal);`;

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;

// Same recipe as AddSemesterDialog.js's submit button — "Save Changes"
// is this dialog's equivalent primary action.
const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as AddSemesterDialog.js. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. */
function applyFocusStyle(el, baseStyle, focusStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/** Same as AddSemesterDialog.js's text-field builder, plus an optional
 * initial `value` so the field can be pre-filled with the selected
 * semester's current value instead of starting blank. */
function createTextField({ id, label, placeholder, value }) {
  const field = createElement('div', { classNames: ['edit-semester-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['edit-semester-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '' },
  });
  input.value = value ?? '';
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/** Same as AddSemesterDialog.js's select-field builder, plus an
 * optional initial `value` so the matching <option> is pre-selected
 * instead of defaulting to the first one. */
function createSelectField({ id, label, options, value }) {
  const field = createElement('div', { classNames: ['edit-semester-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['edit-semester-select'], attrs: { id } });
  options.forEach((optionLabel) => {
    select.appendChild(createElement('option', { attrs: { value: optionLabel }, text: optionLabel }));
  });
  if (value !== undefined) select.value = value;
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   semester: { id: string|number, semester: string, type: string, year: string, status: string },
 *   onCancel?: () => void,
 *   onSubmit?: (row: { id: string|number, semester: string, type: string, year: string, status: string }) => void,
 * }} props `semester` is the row being edited — its current values pre-fill
 *   the four fields, and its `id` (plus any other property it carries) is
 *   passed through untouched via `onSubmit` so the caller can find and
 *   replace the right row.
 * @returns {HTMLElement} A full-viewport `<div class="edit-semester-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a successful "Save
 *   Changes" submit, which additionally calls `onSubmit` with the
 *   edited row.
 */
export function createEditSemesterDialog({ semester = {}, onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `edit-semester-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['edit-semester-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['edit-semester-dialog'],
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
      style: DIALOG_STYLE,
    },
  });

  function close() {
    overlay.remove();
  }

  // Backdrop click closes, same as Cancel — only when the click
  // actually lands on the backdrop itself, not on the dialog box.
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      close();
      onCancel?.();
    }
  });

  // Escape closes, same as Cancel. Kept scoped to the dialog element
  // (not `document`) so there's no global listener to leak if this
  // panel is torn down while open.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Edit Semester' }));

  // ── Fields: Semester Name / Type / Academic Year / Status — each
  // ── pre-filled from the `semester` row passed in. ──
  const fieldsWrap = createElement('div', { classNames: ['edit-semester-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const nameField = createTextField({
    id: `edit-semester-name-${dialogSeq}`,
    label: 'Semester Name',
    placeholder: 'e.g. 3rd Year Odd Semester',
    value: semester.semester,
  });
  fieldsWrap.appendChild(nameField.field);

  const typeField = createSelectField({
    id: `edit-semester-type-${dialogSeq}`,
    label: 'Type',
    options: ['Odd', 'Even'],
    value: semester.type,
  });
  fieldsWrap.appendChild(typeField.field);

  // Same placeholder-only option set as AddSemesterDialog.js's year
  // field — not derived from config/academic.config.js's
  // ACADEMIC_STRUCTURE, for the same reasoning given there.
  const yearField = createSelectField({
    id: `edit-semester-year-${dialogSeq}`,
    label: 'Academic Year',
    options: ['1st Year', '2nd Year', '3rd Year', '4th Year'],
    value: semester.year,
  });
  fieldsWrap.appendChild(yearField.field);

  const statusField = createSelectField({
    id: `edit-semester-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Planned', 'Inactive'],
    value: semester.status,
  });
  fieldsWrap.appendChild(statusField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Save Changes ──
  const footer = createElement('div', { classNames: ['edit-semester-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['edit-semester-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['edit-semester-submit-btn'],
    attrs: { type: 'button' },
    text: 'Save Changes',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  // Reads the four fields' current (unvalidated) values, closes the
  // dialog the same way Cancel/backdrop/Escape do, then hands the
  // edited row — original id (and any other property `semester`
  // carried) included — up via `onSubmit`. Still no validation, no
  // database, no services — this dialog doesn't know or care what the
  // caller does with the values.
  submitBtn.addEventListener('click', () => {
    const updatedRow = {
      ...semester,
      semester: nameField.control.value,
      type: typeField.control.value,
      year: yearField.control.value,
      status: statusField.control.value,
    };
    close();
    onSubmit?.(updatedRow);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus the first field once mounted (caller appends `overlay`
  // synchronously right after calling this factory).
  setTimeout(() => nameField.control.focus(), 0);

  return overlay;
}

export default createEditSemesterDialog;

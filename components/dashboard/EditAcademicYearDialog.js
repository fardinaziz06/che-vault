/**
 * components/dashboard/EditAcademicYearDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Edit Academic Year" dialog (Stabilization Pass — Academic Years
 * CRUD fix). Opened by components/dashboard/AcademicYearsPanel.js
 * when a row's "Edit" button is clicked.
 *
 * A sibling of components/dashboard/AddAcademicYearDialog.js: same
 * three fields (Academic Year, Status, Total Semesters), same overlay
 * / dialog chrome, and the same Cancel + backdrop-click +
 * Escape-to-close behaviour, with styling copied 1:1 from that file
 * (see AddSemesterDialog.js's own header for why it's inline rather
 * than living in styles/pages/admin.css). Three differences from that
 * dialog: the title reads "Edit Academic Year" (not "Add Academic
 * Year"), the submit button reads "Save Changes" (not "Add Academic
 * Year"), and every field is pre-filled from the `academicYear` row
 * passed in, instead of starting blank. Also the direct Academic
 * Years equivalent of components/dashboard/EditSemesterDialog.js /
 * components/dashboard/EditSubjectDialog.js at that same stage for
 * Semesters/Subjects.
 *
 * Still local-state-only, same spirit as AddAcademicYearDialog.js: no
 * data fetching, no CRUD, no validation, no database writes. "Cancel",
 * the backdrop, and Escape all close the dialog without calling
 * `onSubmit`. "Save Changes" reads the three fields' current
 * (unvalidated) values, closes the dialog the same way, and calls
 * `onSubmit` with the edited row — the original row's `id` (and any
 * other property it carried) plus the three fields' current values —
 * so the caller can find and replace the right row. This file only
 * knows about its own three fields and the row it was given to
 * pre-fill them from; turning that payload into an update to the
 * academic years list is components/dashboard/AcademicYearsPanel.js's
 * job, not this dialog's.
 *
 * Follows the same convention as AddAcademicYearDialog.js /
 * AcademicYearsPanel.js: a factory function returning a plain
 * HTMLElement, content-agnostic (data + callbacks come in as props),
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — copied 1:1 from AddAcademicYearDialog.js
// ── so this dialog is visually identical to it (see
// ── AddSemesterDialog.js's own header for why styling here is inline
// ── rather than in admin.css). ──────────────────────────────────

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

// Same recipe as AddAcademicYearDialog.js's submit button — "Save
// Changes" is this dialog's equivalent primary action.
const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as AddAcademicYearDialog.js. */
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

/** Same as AddAcademicYearDialog.js's text/number field builder, plus
 * an optional initial `value` so the field can be pre-filled with the
 * selected academic year's current value instead of starting blank. */
function createInputField({ id, label, placeholder, type = 'text', value }) {
  const field = createElement('div', { classNames: ['edit-academic-year-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['edit-academic-year-input'],
    attrs: { id, type, placeholder: placeholder ?? '' },
  });
  input.value = value ?? '';
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/** Same as AddAcademicYearDialog.js's select-field builder, plus an
 * optional initial `value` so the matching <option> is pre-selected
 * instead of defaulting to the first one. */
function createSelectField({ id, label, options, value }) {
  const field = createElement('div', { classNames: ['edit-academic-year-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['edit-academic-year-select'], attrs: { id } });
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
 *   academicYear: { id: string|number, year: string, status: string, semesters: number|string },
 *   onCancel?: () => void,
 *   onSubmit?: (row: { id: string|number, year: string, status: string, semesters: string }) => void,
 * }} props `academicYear` is the row being edited — its current values
 *   pre-fill the three fields, and its `id` (plus any other property
 *   it carries) is passed through untouched via `onSubmit` so the
 *   caller can find and replace the right row.
 * @returns {HTMLElement} A full-viewport `<div class="edit-academic-year-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a successful "Save
 *   Changes" submit, which additionally calls `onSubmit` with the
 *   edited row.
 */
export function createEditAcademicYearDialog({ academicYear = {}, onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `edit-academic-year-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['edit-academic-year-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['edit-academic-year-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Edit Academic Year' }));

  // ── Fields: Academic Year / Status / Total Semesters — each
  // ── pre-filled from the `academicYear` row passed in. ──
  const fieldsWrap = createElement('div', { classNames: ['edit-academic-year-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const yearField = createInputField({
    id: `edit-academic-year-year-${dialogSeq}`,
    label: 'Academic Year',
    placeholder: 'e.g. 3rd Year',
    value: academicYear.year,
  });
  fieldsWrap.appendChild(yearField.field);

  // Same two-option vocabulary as AddAcademicYearDialog.js's own
  // Status field (see that file's header re: the two badge variants
  // styles/pages/admin.css actually defines for this panel).
  const statusField = createSelectField({
    id: `edit-academic-year-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Inactive'],
    value: academicYear.status,
  });
  fieldsWrap.appendChild(statusField.field);

  const semestersField = createInputField({
    id: `edit-academic-year-semesters-${dialogSeq}`,
    label: 'Total Semesters',
    placeholder: 'e.g. 2',
    type: 'number',
    value: academicYear.semesters,
  });
  fieldsWrap.appendChild(semestersField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Save Changes ──
  const footer = createElement('div', { classNames: ['edit-academic-year-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['edit-academic-year-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['edit-academic-year-submit-btn'],
    attrs: { type: 'button' },
    text: 'Save Changes',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  // Reads the three fields' current (unvalidated) values, closes the
  // dialog the same way Cancel/backdrop/Escape do, then hands the
  // edited row — original id (and any other property `academicYear`
  // carried) included — up via `onSubmit`. Still no validation, no
  // database, no services — this dialog doesn't know or care what the
  // caller does with the values.
  submitBtn.addEventListener('click', () => {
    const updatedRow = {
      ...academicYear,
      year: yearField.control.value,
      status: statusField.control.value,
      semesters: semestersField.control.value,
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
  setTimeout(() => yearField.control.focus(), 0);

  return overlay;
}

export default createEditAcademicYearDialog;

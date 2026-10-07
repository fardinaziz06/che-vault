/**
 * components/dashboard/AddAcademicYearDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Academic Year" dialog (Stabilization Pass — Academic Years
 * CRUD fix). Opened by components/dashboard/AcademicYearsPanel.js
 * when its "+ Add Academic Year" button is clicked, in place of the
 * no-op click handler that button fired before.
 *
 * The Academic Years equivalent of components/dashboard/AddSemesterDialog.js
 * and components/dashboard/AddSubjectDialog.js, built to the same
 * "UI + local logic" shape those two ended up at: three plain,
 * unvalidated fields — Academic Year, Status, Total Semesters — one
 * per non-Actions column of AcademicYearsPanel.js's table ('Academic
 * Year', 'Status', 'Total Semesters'). "Status" only has
 * Active/Inactive, matching the two badge variants
 * styles/pages/admin.css actually defines
 * (.academic-status-badge--active / --inactive) — not Semesters'
 * three-option Active/Planned/Inactive, since there is no
 * `--planned` variant for this panel's badge.
 *
 * "Cancel", the backdrop, and Escape all close the dialog without
 * calling `onSubmit`. "Add Academic Year" (the submit button) reads
 * the three fields' current (unvalidated) values, closes the dialog
 * the same way, and calls `onSubmit` with those raw values (e.g.
 * `{ year, status, semesters }`). Still no validation: whatever a
 * field holds, blank or not, is passed through as-is. Turning that
 * payload into a full table row (stamping an id) and appending it to
 * the list is components/dashboard/AcademicYearsPanel.js's job, not
 * this dialog's.
 *
 * Follows the same convention as every other file in this directory:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (only callbacks come in as props), no services/*.service.js
 * imports. Styling is inline, copied 1:1 from AddSemesterDialog.js /
 * AddSubjectDialog.js (see AddSemesterDialog.js's own header for why
 * it's inline rather than living in styles/pages/admin.css) — same
 * reasoning noted in that stylesheet's own Resource Upload comment
 * ("same reasoning as the Academic Manager's Add/Edit dialogs").
 * Deliberately not importing from those sibling files, though — each
 * dialog here is self-contained, with its own copied style constants,
 * rather than sharing a module.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — copied 1:1 from AddSemesterDialog.js /
// ── AddSubjectDialog.js so this dialog is visually identical to the
// ── existing Semester/Subject dialogs. ──────────────────────────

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

// Same recipe as AcademicYearsPanel.js's "+ Add Academic Year" button
// (.academic-add-btn) — the dialog's submit button is that same
// primary action, just rendered inside the modal instead of the
// panel header.
const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as the Semester/Subject dialogs. */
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

/**
 * Text/number input field builder. `type` defaults to 'text'; the
 * Total Semesters field passes 'number' — same shape as
 * AddSubjectDialog.js's own createInputField() for its Credits field.
 */
function createInputField({ id, label, placeholder, type = 'text' }) {
  const field = createElement('div', { classNames: ['add-academic-year-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-academic-year-input'],
    attrs: { id, type, placeholder: placeholder ?? '' },
  });
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/** Dropdown field builder — same `{ field, control }` shape as createInputField() above. */
function createSelectField({ id, label, options }) {
  const field = createElement('div', { classNames: ['add-academic-year-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['add-academic-year-select'], attrs: { id } });
  options.forEach((optionLabel) => {
    select.appendChild(createElement('option', { attrs: { value: optionLabel }, text: optionLabel }));
  });
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   onCancel?: () => void,
 *   onSubmit?: (values: { year: string, status: string, semesters: string }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-academic-year-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a successful "Add
 *   Academic Year" submit, which additionally calls `onSubmit` with
 *   the three fields' raw (unvalidated) values.
 */
export function createAddAcademicYearDialog({ onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-academic-year-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-academic-year-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-academic-year-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Academic Year' }));

  // ── Fields: Academic Year / Status / Total Semesters ──
  const fieldsWrap = createElement('div', { classNames: ['add-academic-year-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const yearField = createInputField({
    id: `add-academic-year-year-${dialogSeq}`,
    label: 'Academic Year',
    placeholder: 'e.g. 3rd Year',
  });
  fieldsWrap.appendChild(yearField.field);

  // Two options, matching the two badge variants styles/pages/admin.css
  // actually defines for this panel (.academic-status-badge--active /
  // --inactive) — not Semesters' three-option Active/Planned/Inactive.
  const statusField = createSelectField({
    id: `add-academic-year-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Inactive'],
  });
  fieldsWrap.appendChild(statusField.field);

  const semestersField = createInputField({
    id: `add-academic-year-semesters-${dialogSeq}`,
    label: 'Total Semesters',
    placeholder: 'e.g. 2',
    type: 'number',
  });
  fieldsWrap.appendChild(semestersField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Academic Year ──
  const footer = createElement('div', { classNames: ['add-academic-year-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-academic-year-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['add-academic-year-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Academic Year',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  // Reads the three fields' current (unvalidated) values, closes the
  // dialog the same way Cancel/backdrop/Escape do, then hands those
  // raw values up via `onSubmit`. Still no validation, no database,
  // no services — this dialog doesn't know or care what the caller
  // does with the values.
  submitBtn.addEventListener('click', () => {
    const values = {
      year: yearField.control.value,
      status: statusField.control.value,
      semesters: semestersField.control.value,
    };
    close();
    onSubmit?.(values);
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

export default createAddAcademicYearDialog;

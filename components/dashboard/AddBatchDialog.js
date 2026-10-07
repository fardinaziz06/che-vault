/**
 * components/dashboard/AddBatchDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Batch" dialog. Opened by components/dashboard/BatchesPanel.js
 * when its "+ Add Batch" button is clicked (Sprint 2 Phase 3 — Admin
 * Student Manager).
 *
 * Three fields: Label (e.g. "2021 Batch"), Intake Year (2000-2100 —
 * 013_batch_and_student_directory.sql's own CHECK constraint), and
 * Status (Active/Inactive, batches.is_active — defaults to Active,
 * same convention AddSubjectDialog.js's own Status field uses).
 * `display_order` is deliberately not a field here — see
 * students.service.js#BATCH_WRITABLE_FIELDS's own comment for why.
 *
 * Overlay/dialog chrome (title, fields wrapper, footer, Cancel/Submit
 * buttons, backdrop-click/Escape-to-close) is copied 1:1 from
 * AddSubjectDialog.js, same as every dialog in this directory. Label
 * and Intake Year are genuinely required (batches.label /
 * batches.intake_year are both NOT NULL), so — unlike
 * AddSubjectDialog.js, which does no validation of its own — this
 * dialog borrows UploadResourceDialog.js's inline-error-slot pattern
 * for those two fields instead (setError()/aria-invalid/red border,
 * first invalid field gets focus, dialog stays open until both pass).
 * Status has nothing to validate, so it stays a plain, error-less
 * select, same as AddSubjectDialog.js's own Status field.
 *
 * "Cancel", the backdrop, and Escape all close without validating or
 * calling `onSubmit`. This file still does no service import and
 * doesn't know whether the write succeeds — BatchesPanel.js /
 * pages/admin/AdminStudentsPage.js own that.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isNonEmptyString, isInRange } from '../../utils/validators.js';

// ── Inline style constants — copied 1:1 from AddSubjectDialog.js,
// ── plus the error-slot recipes copied 1:1 from
// ── UploadResourceDialog.js so a required field looks identical
// ── wherever it appears in the Admin Console. ──────────────────────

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
const INPUT_ERROR_STYLE = `${CONTROL_BASE_STYLE}border-color:var(--red);`;
const SELECT_STYLE = `${CONTROL_BASE_STYLE}cursor:pointer;`;
const SELECT_FOCUS_STYLE = `${SELECT_STYLE}border-color:var(--teal);`;

const ERROR_TEXT_STYLE = 'font-family:var(--ff-body);font-size:12px;color:var(--red);line-height:1.4;';

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;

const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every dialog in this directory. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. Skipped while invalid, so the red border wins until setError() clears it — same as UploadResourceDialog.js's own version. */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * Text/number input field builder with an inline error slot — same
 * shape as UploadResourceDialog.js#createTextField().
 * @returns {{ field: HTMLElement, control: HTMLInputElement, setError: (message: string|null) => void }}
 */
function createInputField({ id, label, placeholder, type = 'text' }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['add-batch-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-batch-input'],
    attrs: { id, type, placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });

  const errorEl = createElement('p', {
    classNames: ['add-batch-field-error'],
    attrs: { id: errorId, style: `${ERROR_TEXT_STYLE}display:none;`, role: 'alert' },
  });

  let invalid = false;
  function setError(message) {
    invalid = Boolean(message);
    errorEl.textContent = message || '';
    errorEl.style.display = message ? 'block' : 'none';
    input.style.cssText = invalid ? INPUT_ERROR_STYLE : INPUT_STYLE;
    if (invalid) input.setAttribute('aria-invalid', 'true');
    else input.removeAttribute('aria-invalid');
  }

  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE, () => invalid);
  input.addEventListener('input', () => { if (invalid) setError(null); });

  field.appendChild(input);
  field.appendChild(errorEl);
  return { field, control: input, setError };
}

/** Dropdown field builder, no error slot — Status has nothing to validate. Same dual-shape option support (`'Active'` or `{value,label}`) as AddSubjectDialog.js's own version. */
function createSelectField({ id, label, options }) {
  const field = createElement('div', { classNames: ['add-batch-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['add-batch-select'], attrs: { id } });
  options.forEach((option) => {
    const value = typeof option === 'string' ? option : option.value;
    const optionLabel = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value }, text: optionLabel }));
  });
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   onCancel?: () => void,
 *   onSubmit?: (values: { label: string, intake_year: number, is_active: boolean }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-batch-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a validated "Add
 *   Batch", which additionally calls `onSubmit` with the three
 *   fields' values.
 */
export function createAddBatchDialog({ onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-batch-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-batch-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-batch-dialog'],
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

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) {
      close();
      onCancel?.();
    }
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Batch' }));

  // ── Fields: Label / Intake Year / Status ──
  const fieldsWrap = createElement('div', { classNames: ['add-batch-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const labelField = createInputField({
    id: `add-batch-label-${dialogSeq}`,
    label: 'Label',
    placeholder: 'e.g. 2021 Batch',
  });
  fieldsWrap.appendChild(labelField.field);

  const yearField = createInputField({
    id: `add-batch-intake-year-${dialogSeq}`,
    label: 'Intake Year',
    placeholder: 'e.g. 2021',
    type: 'number',
  });
  fieldsWrap.appendChild(yearField.field);

  const statusField = createSelectField({
    id: `add-batch-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Inactive'],
  });
  fieldsWrap.appendChild(statusField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Batch ──
  const footer = createElement('div', { classNames: ['add-batch-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-batch-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['add-batch-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Batch',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  submitBtn.addEventListener('click', () => {
    const rawYear = yearField.control.value.trim();
    const values = {
      label: labelField.control.value.trim(),
      intake_year: rawYear === '' ? NaN : Number(rawYear),
      is_active: statusField.control.value === 'Active',
    };

    let firstInvalid = null;
    labelField.setError(null);
    yearField.setError(null);

    if (!isNonEmptyString(values.label)) {
      labelField.setError('Please enter a batch label.');
      firstInvalid = firstInvalid || labelField.control;
    }
    if (Number.isNaN(values.intake_year) || !isInRange(values.intake_year, 2000, 2100)) {
      yearField.setError('Please enter a year between 2000 and 2100.');
      firstInvalid = firstInvalid || yearField.control;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return; // stay open — no onSubmit, nothing saved
    }

    close();
    onSubmit?.(values);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  setTimeout(() => labelField.control.focus(), 0);

  return overlay;
}

export default createAddBatchDialog;

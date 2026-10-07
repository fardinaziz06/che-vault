/**
 * components/dashboard/EditBatchDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Edit Batch" dialog. Opened by components/dashboard/BatchesPanel.js
 * when a row's "Edit" button is clicked (Sprint 2 Phase 3 — Admin
 * Student Manager).
 *
 * A sibling of AddBatchDialog.js: same three fields (Label, Intake
 * Year, Status), same overlay/dialog chrome, same validation (Label/
 * Intake Year required, Intake Year checked against 2000-2100), same
 * Cancel + backdrop-click + Escape-to-close behaviour, styling copied
 * 1:1 from that file. Three differences: the title reads "Edit
 * Batch", the submit button reads "Save Changes", and every field is
 * pre-filled from the `batch` row passed in instead of starting
 * blank — same relationship AddSubjectDialog.js/EditSubjectDialog.js
 * already have.
 *
 * "Save Changes" validates, closes the dialog, and calls `onSubmit`
 * with `{ id, ...values }` — the original row's id plus the edited
 * values — so the caller (BatchesPanel.js / AdminStudentsPage.js,
 * which owns the real write) knows which row to update.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isNonEmptyString, isInRange } from '../../utils/validators.js';

// ── Inline style constants — copied 1:1 from AddBatchDialog.js. ──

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

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. Skipped while invalid — see AddBatchDialog.js's own copy. */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * Text/number input field builder with an inline error slot and an
 * optional initial `value` to pre-fill from — AddBatchDialog.js's
 * createInputField() plus EditSubjectDialog.js's pre-fill support.
 * @returns {{ field: HTMLElement, control: HTMLInputElement, setError: (message: string|null) => void }}
 */
function createInputField({ id, label, placeholder, type = 'text', value }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['edit-batch-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['edit-batch-input'],
    attrs: { id, type, placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });
  input.value = value ?? '';

  const errorEl = createElement('p', {
    classNames: ['edit-batch-field-error'],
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

/** Dropdown field builder with an optional initial `value` — no error slot, Status has nothing to validate. */
function createSelectField({ id, label, options, value }) {
  const field = createElement('div', { classNames: ['edit-batch-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['edit-batch-select'], attrs: { id } });
  options.forEach((option) => {
    const optionValue = typeof option === 'string' ? option : option.value;
    const optionLabel = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value: optionValue }, text: optionLabel }));
  });
  if (value !== undefined) select.value = value;
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   batch: { id: string, label: string, intake_year: number, is_active: boolean },
 *   onCancel?: () => void,
 *   onSubmit?: (updatedRow: { id: string, label: string, intake_year: number, is_active: boolean }) => void,
 * }} props `batch` is the row being edited — its current values
 *   pre-fill the three fields, and its `id` is passed through via
 *   `onSubmit` so the caller knows which row to update.
 * @returns {HTMLElement} A full-viewport `<div class="edit-batch-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a validated "Save
 *   Changes", which additionally calls `onSubmit` with the edited row.
 */
export function createEditBatchDialog({ batch = {}, onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `edit-batch-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['edit-batch-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['edit-batch-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Edit Batch' }));

  // ── Fields: Label / Intake Year / Status — each pre-filled from `batch`. ──
  const fieldsWrap = createElement('div', { classNames: ['edit-batch-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const labelField = createInputField({
    id: `edit-batch-label-${dialogSeq}`,
    label: 'Label',
    placeholder: 'e.g. 2021 Batch',
    value: batch.label,
  });
  fieldsWrap.appendChild(labelField.field);

  const yearField = createInputField({
    id: `edit-batch-intake-year-${dialogSeq}`,
    label: 'Intake Year',
    placeholder: 'e.g. 2021',
    type: 'number',
    value: batch.intake_year,
  });
  fieldsWrap.appendChild(yearField.field);

  const statusField = createSelectField({
    id: `edit-batch-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Inactive'],
    value: batch.is_active === false ? 'Inactive' : 'Active',
  });
  fieldsWrap.appendChild(statusField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Save Changes ──
  const footer = createElement('div', { classNames: ['edit-batch-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['edit-batch-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['edit-batch-submit-btn'],
    attrs: { type: 'button' },
    text: 'Save Changes',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  submitBtn.addEventListener('click', () => {
    const rawYear = yearField.control.value.trim();
    const values = {
      id: batch.id,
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

export default createEditBatchDialog;

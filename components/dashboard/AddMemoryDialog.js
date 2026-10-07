/**
 * components/dashboard/AddMemoryDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Memory" dialog — Sprint 3 Phase 3A (Admin Gallery Memory
 * Management). Opened by components/dashboard/GalleryMemoriesPage.js
 * when its "+ Add Memory" button is clicked.
 *
 * One field: Title — the entire `gallery_memories` schema (migration
 * 015; see services/gallery.service.js's own header for why there's
 * nothing else to collect — "the memory title is enough" per this
 * feature's own brief). Required, non-blank after trimming
 * (gallery_memories_title_not_blank, 015's own CHECK constraint).
 *
 * Overlay/dialog chrome and the inline-error-slot field pattern are
 * copied 1:1 from AddBatchDialog.js (itself copied from
 * AddSubjectDialog.js) — same as every dialog in this directory —
 * trimmed down to this one required field (no second/third field, no
 * Status select: gallery_memories has neither an intake-year-style
 * column nor an is_active flag).
 *
 * "Cancel", the backdrop, and Escape all close without validating or
 * calling `onSubmit`. This file does no service import and doesn't
 * know whether the write succeeds — AdminGalleryPage.js (via
 * GalleryMemoriesPage.js) owns that.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isNonEmptyString } from '../../utils/validators.js';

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

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. Skipped while invalid, so the red border wins until setError() clears it — same as AddBatchDialog.js's own version. */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * Text input field builder with an inline error slot — same shape as
 * AddBatchDialog.js#createInputField(), minus the `type`/number
 * support that file's Intake Year field needed (Title is always
 * plain text).
 * @returns {{ field: HTMLElement, control: HTMLInputElement, setError: (message: string|null) => void }}
 */
function createInputField({ id, label, placeholder }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['add-memory-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-memory-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });

  const errorEl = createElement('p', {
    classNames: ['add-memory-field-error'],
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

/**
 * @param {{
 *   onCancel?: () => void,
 *   onSubmit?: (values: { title: string }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-memory-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a validated "Add
 *   Memory", which additionally calls `onSubmit` with the trimmed title.
 */
export function createAddMemoryDialog({ onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-memory-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-memory-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-memory-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Memory' }));

  // ── Fields: Title ──
  const fieldsWrap = createElement('div', { classNames: ['add-memory-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const titleField = createInputField({
    id: `add-memory-title-${dialogSeq}`,
    label: 'Title',
    placeholder: 'e.g. Department Night 2026',
  });
  fieldsWrap.appendChild(titleField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Memory ──
  const footer = createElement('div', { classNames: ['add-memory-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-memory-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['add-memory-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Memory',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  submitBtn.addEventListener('click', () => {
    const values = { title: titleField.control.value.trim() };

    titleField.setError(null);

    if (!isNonEmptyString(values.title)) {
      titleField.setError('Please enter a title.');
      titleField.control.focus();
      return; // stay open — no onSubmit, nothing saved
    }

    close();
    onSubmit?.(values);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  setTimeout(() => titleField.control.focus(), 0);

  return overlay;
}

export default createAddMemoryDialog;

/**
 * components/dashboard/ArchiveYearDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Archive Resource" prompt (Sprint 1 — Archive System, Phase 2).
 * Opened by components/dashboard/ResourceCategoryPage.js when a row's
 * new "Archive" button is clicked, the same way
 * DeleteConfirmationDialog.js is opened for "Delete".
 *
 * A sibling of DeleteConfirmationDialog.js / AddSemesterDialog.js:
 * same overlay/dialog chrome, same Cancel + backdrop-click +
 * Escape-to-close behaviour, styling copied 1:1 from those files (see
 * AddSemesterDialog.js's own header for why it's inline rather than
 * living in styles/pages/admin.css). Unlike the plain Delete
 * confirmation, this dialog has one field — Archive Year — since
 * archiveResourceFile() (services/storage.service.js) requires one:
 * the resources table's `resources_archive_consistency` /
 * `resources_archive_year_range` CHECK constraints
 * (database/migrations/005_resource_architecture.sql) mean a resource
 * can't be archived without a year, and that year must be a whole
 * number between 2000 and 2100. Validated here, client-side, with the
 * same createTextField()-with-setError() shape
 * UploadResourceDialog.js already established, so a bad value never
 * reaches the database as a rejected write.
 *
 * "Archive" reuses the app's teal "primary/constructive action"
 * recipe (same as AddSemesterDialog.js's submit button) rather than
 * Delete's red one — archiving isn't destructive the way deleting is
 * (services/storage.service.js#restoreResourceFile() reverses it).
 *
 * Deliberately content-agnostic and knows nothing about Storage or
 * the resources table itself: "Archive" closes the dialog and calls
 * `onConfirm(archiveYear)` with the validated year as a number —
 * calling archiveResourceFile() and refreshing whatever list this
 * came from is the caller's job (see AdminResourcesPage.js's
 * handleArchiveResource()), same division of responsibility
 * DeleteConfirmationDialog.js already uses for onConfirm.
 *
 * Follows the same convention as every other file in this directory:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (data + callbacks come in as props), no services/*.service.js
 * imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isNonEmptyString, isInRange } from '../../utils/validators.js';

// ── Inline style constants — overlay/dialog/title/message/footer
// ── copied 1:1 from DeleteConfirmationDialog.js; field/input/error
// ── copied 1:1 from UploadResourceDialog.js; submit button copied
// ── 1:1 from AddSemesterDialog.js's teal "primary action" recipe. ──

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:20px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);'; // shadow copied from .admin-profile-menu

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';

const MESSAGE_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text2);line-height:1.5;';
const MESSAGE_EMPHASIS_STYLE = 'color:var(--text);font-weight:600;';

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

// Same teal recipe as AddSemesterDialog.js's "Add Semester" submit
// button — archiving is a constructive (and reversible, via Restore)
// action, not a destructive one, so this doesn't borrow Delete's red.
const CONFIRM_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const CONFIRM_BTN_HOVER_STYLE = `${CONFIRM_BTN_STYLE}background:rgba(93,202,165,0.2);`;

const MIN_ARCHIVE_YEAR = 2000;
const MAX_ARCHIVE_YEAR = 2100;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every other dialog in this directory. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/** Same idea as applyHoverStyle(), for the input's focus/blur state. Skipped while showing an error, so the red border wins until setError() clears it — same as UploadResourceDialog.js's applyFocusStyle(). */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * Archive Year field — a number input with an inline error slot, same
 * shape as UploadResourceDialog.js's createTextField().
 * @returns {{ field: HTMLElement, control: HTMLInputElement, setError: (message: string|null) => void }}
 */
function createYearField({ id, label, value }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['archive-year-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['archive-year-input'],
    attrs: {
      id,
      type: 'number',
      inputmode: 'numeric',
      min: String(MIN_ARCHIVE_YEAR),
      max: String(MAX_ARCHIVE_YEAR),
      step: '1',
      value: value ?? '',
      'aria-describedby': errorId,
    },
  });

  const errorEl = createElement('p', {
    classNames: ['archive-year-field-error'],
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
 *   itemName?: string,
 *   defaultYear?: number,
 *   onCancel?: () => void,
 *   onConfirm?: (archiveYear: number) => void,
 * }} props `defaultYear` pre-fills the field (the caller passes the
 *   current calendar year) — still fully validated/editable, not
 *   assumed correct.
 * @returns {HTMLElement} A full-viewport `<div class="archive-year-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape (calling `onCancel`) — and also
 *   on "Archive" once the year passes validation (calling `onConfirm`
 *   instead, with that year as a number).
 */
export function createArchiveYearDialog({
  itemName = '',
  defaultYear,
  onCancel,
  onConfirm,
} = {}) {
  dialogSeq += 1;
  const titleId = `archive-year-dialog-title-${dialogSeq}`;
  const fieldId = `archive-year-input-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['archive-year-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['archive-year-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Archive Resource' }));

  // ── Message: "Archive "<itemName>"? ..." with itemName emphasized —
  // ── same construction as DeleteConfirmationDialog.js's message. ──
  const messageEl = createElement('p', { classNames: ['archive-year-message'], attrs: { style: MESSAGE_STYLE } });
  messageEl.appendChild(document.createTextNode('Archive "'));
  messageEl.appendChild(createElement('strong', { attrs: { style: MESSAGE_EMPHASIS_STYLE }, text: itemName }));
  messageEl.appendChild(document.createTextNode('"? It will move out of the active Resource Manager into the Archive Manager under the year below. You can restore it later.'));
  dialog.appendChild(messageEl);

  // ── Field: Archive Year ──
  const yearField = createYearField({
    id: fieldId,
    label: 'Archive Year',
    value: defaultYear,
  });
  dialog.appendChild(yearField.field);

  // ── Footer: Cancel / Archive ──
  const footer = createElement('div', { classNames: ['archive-year-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['archive-year-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const confirmBtn = createElement('button', {
    classNames: ['archive-year-confirm-btn'],
    attrs: { type: 'button' },
    text: 'Archive',
  });
  applyHoverStyle(confirmBtn, CONFIRM_BTN_STYLE, CONFIRM_BTN_HOVER_STYLE);
  // Validates the one field client-side against the same bounds the
  // database enforces (resources_archive_year_range, migration 005)
  // so a bad value gets a same-dialog error instead of a rejected
  // write. Only once that passes does this close and call back —
  // same "dialog closes, caller does the real work" split as
  // DeleteConfirmationDialog.js's onConfirm.
  confirmBtn.addEventListener('click', () => {
    const raw = yearField.control.value.trim();
    if (!isNonEmptyString(raw)) {
      yearField.setError('Please enter an archive year.');
      yearField.control.focus();
      return;
    }
    const year = Number(raw);
    if (!Number.isInteger(year) || !isInRange(year, MIN_ARCHIVE_YEAR, MAX_ARCHIVE_YEAR)) {
      yearField.setError(`Enter a whole number between ${MIN_ARCHIVE_YEAR} and ${MAX_ARCHIVE_YEAR}.`);
      yearField.control.focus();
      return;
    }
    close();
    onConfirm?.(year);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus the year field once mounted (caller appends `overlay`
  // synchronously right after calling this factory) — unlike
  // DeleteConfirmationDialog.js (which focuses "Cancel" so a stray
  // Enter/Space can't fire a destructive action), this dialog's
  // primary action isn't destructive and its one field needs a value
  // anyway, so focusing straight into it saves a tab stop.
  setTimeout(() => yearField.control.focus(), 0);

  return overlay;
}

export default createArchiveYearDialog;

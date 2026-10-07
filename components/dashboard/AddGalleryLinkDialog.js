/**
 * components/dashboard/AddGalleryLinkDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Link" dialog (Sprint 3 Phase 3B — Media Uploads + External
 * Links). Opened by components/dashboard/GalleryMemoryDetailPage.js
 * when its "+ Add Link" button is clicked.
 *
 * One field: URL — required, trimmed, and checked with
 * utils/validators.js#isValidUrl() (a plain http(s)-only check via
 * the browser's own URL parser — this feature's own brief: "Do not
 * invent a complicated URL-validation library if the project doesn't
 * already use one"). No title/caption field: 015's own gallery_media
 * table has nothing to hold one (see
 * services/gallery.service.js#addGalleryLink()'s own doc comment) —
 * same "the schema has exactly one thing to collect" shape
 * AddMemoryDialog.js/EditMemoryTitleDialog.js already use for `title`.
 *
 * Overlay/dialog chrome and the inline-error-slot field pattern are
 * copied 1:1 from AddMemoryDialog.js (itself copied from
 * AddBatchDialog.js) — same as every dialog in this directory. Unlike
 * UploadGalleryMediaDialog.js's own sibling in this same phase, this
 * dialog does NOT need a busy/await-onSubmit state: adding a link is
 * one lightweight DB insert with nothing to upload, so the ordinary
 * "validate, close, fire onSubmit" shape every other simple dialog in
 * this directory already uses is the right fit — see this feature's
 * own brief, which only asks for a busy state on the image/video
 * dialog, never this one.
 *
 * "Cancel", the backdrop, and Escape all close without validating or
 * calling `onSubmit`. This file does no service import and doesn't
 * know whether the write succeeds — AdminGalleryPage.js (via
 * GalleryMemoryDetailPage.js) owns that, including the toast on
 * failure this feature's own brief asks for.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isValidUrl } from '../../utils/validators.js';

// ── Inline style constants — copied 1:1 from AddMemoryDialog.js. ──

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:20px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);';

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

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. Skipped while invalid, so the red border wins until setError() clears it. */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * Text input field builder with an inline error slot — same shape as
 * AddMemoryDialog.js#createInputField(), `type="url"` instead of
 * `"text"` (a small native-keyboard/autocomplete assist on mobile;
 * this file's own isValidUrl() import still does the real check —
 * the input type is never relied on for validation).
 * @returns {{ field: HTMLElement, control: HTMLInputElement, setError: (message: string|null) => void }}
 */
function createUrlField({ id, label, placeholder }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['add-gallery-link-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-gallery-link-input'],
    attrs: { id, type: 'url', placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });

  const errorEl = createElement('p', {
    classNames: ['add-gallery-link-field-error'],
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
 *   onSubmit?: (values: { url: string }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-gallery-link-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a validated "Add
 *   Link", which additionally calls `onSubmit` with the trimmed URL.
 */
export function createAddGalleryLinkDialog({ onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-gallery-link-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-gallery-link-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-gallery-link-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Link' }));

  // ── Fields: URL ──
  const fieldsWrap = createElement('div', { classNames: ['add-gallery-link-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const urlField = createUrlField({
    id: `add-gallery-link-url-${dialogSeq}`,
    label: 'URL',
    placeholder: 'https://…',
  });
  fieldsWrap.appendChild(urlField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Link ──
  const footer = createElement('div', { classNames: ['add-gallery-link-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-gallery-link-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['add-gallery-link-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Link',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  submitBtn.addEventListener('click', () => {
    const values = { url: urlField.control.value.trim() };

    urlField.setError(null);

    if (!values.url) {
      urlField.setError('Please enter a URL.');
      urlField.control.focus();
      return; // stay open — no onSubmit, nothing saved
    }
    if (!isValidUrl(values.url)) {
      urlField.setError('Please enter a valid URL (starting with http:// or https://).');
      urlField.control.focus();
      return;
    }

    close();
    onSubmit?.(values);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  setTimeout(() => urlField.control.focus(), 0);

  return overlay;
}

export default createAddGalleryLinkDialog;

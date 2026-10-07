/**
 * components/dashboard/UploadGalleryMediaDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Upload Image" / "Upload Video" dialog (Sprint 3 Phase 3B — Media
 * Uploads + External Links). ONE reusable dialog for both media
 * types, parameterized by `mediaType: 'image'|'video'` — this
 * feature's own brief is explicit ("Do NOT create separate
 * AddImageDialog.js/AddVideoDialog.js unless the existing project
 * architecture absolutely requires separate files" — it doesn't; only
 * the allowed extensions, a couple of labels, and an icon differ
 * between the two, so MEDIA_TYPE_CONFIG below is the only thing that
 * varies). Opened from components/dashboard/GalleryMemoryDetailPage.js's
 * own "+ Upload Images"/"+ Upload Videos" buttons; pages/admin/
 * AdminGalleryPage.js is the controller that actually calls
 * services/gallery.service.js#addGalleryImage()/addGalleryVideo() and
 * refreshes the detail panel on success — this file stays
 * content-agnostic like every other file in this directory: no
 * services/*.service.js import, no AppShellChrome import.
 *
 * File field only — drag & drop zone, selected-file preview, and
 * inline validation error adapted from UploadResourceDialog.js's own
 * equivalent field (same recipe: var(--bg3) fill, dashed
 * var(--border2) idle border, var(--teal) filled/focus, var(--red)
 * error), trimmed down to just that one field since this dialog has
 * nothing else to collect. Validation mirrors this feature's own
 * brief exactly — empty file, unsupported extension, file size over
 * the caller's `maxSizeBytes` (default 100 MB, the Gallery bucket's
 * own limit — config/storage.config.js#MAX_GALLERY_FILE_BYTES,
 * threaded down as a prop rather than imported here, the same
 * "controller resolves config, this file just renders it" split
 * UploadResourceDialog.js's own allowedExtensions/
 * allowedExtensionsDisplay props already use).
 *
 * ONE deliberate departure from every other dialog in this directory
 * (AddMemoryDialog.js, EditMemoryTitleDialog.js, and
 * UploadResourceDialog.js itself): those all close immediately on a
 * validated submit and fire `onSubmit` afterward, fire-and-forget —
 * fine for a fast, single DB write, but this feature's own brief is
 * explicit that the upload dialog must "disable submit while
 * uploading", show "an appropriate busy state", and "close after a
 * successful upload" (i.e. NOT before). So this dialog instead AWAITS
 * `onSubmit(file)` — which AdminGalleryPage.js wires to a handler that
 * calls addGalleryImage()/addGalleryVideo(), shows the success/failure
 * toast itself, and resolves to a boolean: `true` (or nothing at all)
 * closes the dialog; `false` keeps it open with the busy state cleared,
 * so the admin can fix something and retry without losing their place
 * or re-picking the file. No upload progress bar (this feature's own
 * brief: "No upload progress bar is required") — just a disabled
 * submit button reading "Uploading…" for the duration of that one
 * awaited call. Cancel, backdrop-click, and Escape are all suppressed
 * while busy for the same reason the submit button is — there's no
 * in-flight upload to actually abort once it's started.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { isAllowedFileType, isWithinMaxSize } from '../../utils/validators.js';
import { formatFileSize, truncate } from '../../utils/formatters.js';

/** Per-mediaType labels/defaults — the only thing that varies between "Upload Image" and "Upload Video". @readonly */
const MEDIA_TYPE_CONFIG = Object.freeze({
  image: {
    dialogTitle: 'Upload Image',
    submitLabel: 'Upload Image',
    busyLabel: 'Uploading…',
    fileIcon: '🖼️',
    defaultExtensions: ['jpg', 'jpeg', 'png', 'webp', 'gif'],
    defaultExtensionsDisplay: 'JPG, JPEG, PNG, WEBP, or GIF',
  },
  video: {
    dialogTitle: 'Upload Video',
    submitLabel: 'Upload Video',
    busyLabel: 'Uploading…',
    fileIcon: '🎬',
    defaultExtensions: ['mp4', 'mov', 'webm'],
    defaultExtensionsDisplay: 'MP4, MOV, or WEBM',
  },
});

/** Gallery bucket's own limit (migration 015 / config/storage.config.js#MAX_GALLERY_FILE_BYTES) — used only when a caller omits `maxSizeBytes`. */
const DEFAULT_MAX_BYTES = 100 * 1024 * 1024;

function getExtension(file) {
  return (file?.name?.split('.').pop() || '').toLowerCase();
}

// ── Inline style constants — overlay/dialog/title/footer/buttons
// ── adapted from UploadResourceDialog.js (itself copied from
// ── AddSubjectDialog.js/AddSemesterDialog.js); dropzone/file-preview
// ── recipes copied 1:1 from that same file's own equivalent field. ──

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:400px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:18px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);';

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';

const FIELD_STYLE = 'display:flex;flex-direction:column;gap:6px;';
const LABEL_STYLE = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);';
const ERROR_TEXT_STYLE = 'font-family:var(--ff-body);font-size:12px;color:var(--red);line-height:1.4;';

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;
const CANCEL_BTN_DISABLED_STYLE = `${CANCEL_BTN_STYLE}opacity:0.5;cursor:not-allowed;`;

const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;
const SUBMIT_BTN_BUSY_STYLE = `${SUBMIT_BTN_STYLE}opacity:0.65;cursor:not-allowed;`;

const DROPZONE_BASE_STYLE = 'display:flex;flex-direction:column;align-items:center;justify-content:center;'
  + 'gap:6px;text-align:center;border-radius:10px;background:var(--bg3);padding:22px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease,border-color 0.15s ease;outline:none;';

const DROPZONE_BORDER_IDLE = 'border:1px dashed var(--border2);';
const DROPZONE_BORDER_DRAGOVER = 'border:1px solid var(--teal);background:rgba(93,202,165,0.1);';
const DROPZONE_BORDER_FILLED = 'border:1px solid rgba(93,202,165,0.35);';
const DROPZONE_BORDER_ERROR = 'border:1px dashed var(--red);';
const DROPZONE_BORDER_BUSY = 'border:1px solid var(--border2);opacity:0.65;cursor:not-allowed;';

const DROPZONE_CONTENT_STYLE = 'display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;width:100%;';
const DROPZONE_ICON_STYLE = 'font-size:22px;line-height:1;';
const DROPZONE_TEXT_STYLE = 'font-family:var(--ff-body);font-size:13.5px;color:var(--text2);';
const DROPZONE_HINT_STYLE = 'font-family:var(--ff-mono);font-size:10.5px;letter-spacing:0.03em;color:var(--text3);';

const FILE_PREVIEW_ROW_STYLE = 'display:flex;align-items:center;gap:10px;width:100%;';
const FILE_PREVIEW_INFO_STYLE = 'display:flex;flex-direction:column;gap:2px;flex:1 1 auto;min-width:0;';
const FILE_PREVIEW_NAME_STYLE = 'font-family:var(--ff-body);font-size:13.5px;font-weight:500;color:var(--text);'
  + 'text-align:left;word-break:break-word;';
const FILE_PREVIEW_META_STYLE = 'font-family:var(--ff-mono);font-size:11px;color:var(--text3);text-align:left;';

const FILE_REMOVE_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'border-radius:6px;width:26px;height:26px;flex:none;cursor:pointer;font-size:14px;line-height:1;'
  + 'transition:background 0.15s ease,color 0.15s ease,border-color 0.15s ease;';
const FILE_REMOVE_BTN_HOVER_STYLE = `${FILE_REMOVE_BTN_STYLE}background:rgba(226,67,74,0.12);`
  + 'color:var(--red);border-color:rgba(226,67,74,0.35);';

/** Swaps an element's inline style on mouseenter/mouseleave, skipped entirely while `isBusy()` is true so a busy button's dimmed style always wins over hover. */
function applyHoverStyle(el, baseStyle, hoverStyle, isBusy = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { if (!isBusy()) el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { if (!isBusy()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * @param {{
 *   mediaType: 'image'|'video',
 *   allowedExtensions?: string[],
 *   allowedExtensionsDisplay?: string,
 *   maxSizeBytes?: number,
 *   onCancel?: () => void,
 *   onSubmit?: (file: File) => (boolean|void|Promise<boolean|void>),
 *     // Awaited. Return/resolve `false` to keep the dialog open
 *     // (e.g. the upload failed) — anything else closes it. See this
 *     // file's header for why this differs from every sibling dialog.
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="upload-gallery-media-dialog-overlay">`.
 *   Append it to the DOM to show the dialog.
 */
export function createUploadGalleryMediaDialog({
  mediaType,
  allowedExtensions,
  allowedExtensionsDisplay,
  maxSizeBytes = DEFAULT_MAX_BYTES,
  onCancel,
  onSubmit,
} = {}) {
  const config = MEDIA_TYPE_CONFIG[mediaType] || MEDIA_TYPE_CONFIG.image;
  const extensions = allowedExtensions || config.defaultExtensions;
  const extensionsDisplay = allowedExtensionsDisplay || config.defaultExtensionsDisplay;

  dialogSeq += 1;
  const titleId = `upload-gallery-media-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['upload-gallery-media-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['upload-gallery-media-dialog'],
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
      style: DIALOG_STYLE,
    },
  });

  let busy = false;

  function close() {
    overlay.remove();
  }

  overlay.addEventListener('click', (event) => {
    if (busy) return; // no in-flight upload can actually be aborted — see this file's header
    if (event.target === overlay) {
      close();
      onCancel?.();
    }
  });

  dialog.addEventListener('keydown', (event) => {
    if (busy) return;
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: config.dialogTitle }));

  // ── File field: label + drag & drop zone + inline error ──
  const fileFieldId = `upload-gallery-media-file-${dialogSeq}`;
  const fileLabelId = `${fileFieldId}-label`;
  const fileErrorId = `${fileFieldId}-error`;

  const fileField = createElement('div', { classNames: ['upload-gallery-media-field'], attrs: { style: FIELD_STYLE } });
  fileField.appendChild(createElement('label', { attrs: { id: fileLabelId, style: LABEL_STYLE }, text: 'File' }));

  const fileInput = createElement('input', {
    attrs: {
      id: fileFieldId,
      type: 'file',
      accept: extensions.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });

  const dropzone = createElement('div', {
    classNames: ['upload-gallery-media-dropzone'],
    attrs: {
      role: 'button',
      tabindex: '0',
      'aria-labelledby': fileLabelId,
      'aria-describedby': fileErrorId,
    },
  });
  const dropzoneContent = createElement('div', { attrs: { style: DROPZONE_CONTENT_STYLE } });
  dropzone.appendChild(dropzoneContent);

  const fileErrorEl = createElement('p', {
    classNames: ['upload-gallery-media-field-error'],
    attrs: { id: fileErrorId, style: `${ERROR_TEXT_STYLE}display:none;`, role: 'alert' },
  });

  let selectedFile = null;
  let isDragOver = false;
  let fileErrorMessage = null;

  function renderDropzone() {
    let borderStyle = DROPZONE_BORDER_IDLE;
    if (busy) borderStyle = DROPZONE_BORDER_BUSY;
    else if (isDragOver) borderStyle = DROPZONE_BORDER_DRAGOVER;
    else if (fileErrorMessage) borderStyle = DROPZONE_BORDER_ERROR;
    else if (selectedFile) borderStyle = DROPZONE_BORDER_FILLED;
    dropzone.style.cssText = DROPZONE_BASE_STYLE + borderStyle;

    removeChildren(dropzoneContent);

    if (selectedFile) {
      const row = createElement('div', { attrs: { style: FILE_PREVIEW_ROW_STYLE } });

      row.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true', style: 'font-size:20px;flex:none;' }, text: config.fileIcon }));

      const info = createElement('div', { attrs: { style: FILE_PREVIEW_INFO_STYLE } });
      info.appendChild(createElement('span', { attrs: { style: FILE_PREVIEW_NAME_STYLE }, text: truncate(selectedFile.name, 42) }));
      info.appendChild(createElement('span', { attrs: { style: FILE_PREVIEW_META_STYLE }, text: formatFileSize(selectedFile.size) }));
      row.appendChild(info);

      if (!busy) {
        const removeBtn = createElement('button', { attrs: { type: 'button', 'aria-label': 'Remove selected file' }, text: '×' });
        applyHoverStyle(removeBtn, FILE_REMOVE_BTN_STYLE, FILE_REMOVE_BTN_HOVER_STYLE);
        removeBtn.addEventListener('click', (event) => {
          event.stopPropagation();
          selectedFile = null;
          fileErrorMessage = null;
          renderDropzone();
        });
        row.appendChild(removeBtn);
      }

      dropzoneContent.appendChild(row);
    } else {
      dropzoneContent.appendChild(createElement('span', {
        attrs: { 'aria-hidden': 'true', style: DROPZONE_ICON_STYLE },
        text: '📤',
      }));
      dropzoneContent.appendChild(createElement('p', {
        attrs: { style: `${DROPZONE_TEXT_STYLE}margin:0;` },
        text: isDragOver ? 'Drop your file here' : 'Drag & drop a file here, or click to browse',
      }));
      dropzoneContent.appendChild(createElement('p', {
        attrs: { style: `${DROPZONE_HINT_STYLE}margin:0;` },
        text: extensionsDisplay,
      }));
    }

    fileErrorEl.textContent = fileErrorMessage || '';
    fileErrorEl.style.display = fileErrorMessage ? 'block' : 'none';
  }

  function setFileError(message) {
    fileErrorMessage = message;
    renderDropzone();
  }

  function handleFileSelected(file) {
    selectedFile = file;
    fileErrorMessage = isAllowedFileType(file, extensions)
      ? null
      : `Unsupported file type. Please choose a ${extensionsDisplay} file.`;
    renderDropzone();
  }

  dropzone.addEventListener('click', () => { if (!busy) fileInput.click(); });
  dropzone.addEventListener('keydown', (event) => {
    if (busy) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      fileInput.click();
    }
  });

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    if (file) handleFileSelected(file);
    fileInput.value = ''; // so re-picking the same file still fires 'change'
  });

  // Drag & drop — same dragCounter-guarded enter/leave shape as
  // UploadResourceDialog.js's own dropzone (see that file for why a
  // counter is needed rather than a plain boolean).
  let dragCounter = 0;

  dropzone.addEventListener('dragenter', (event) => {
    event.preventDefault();
    if (busy) return;
    dragCounter += 1;
    isDragOver = true;
    renderDropzone();
  });
  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault(); // required for 'drop' to fire at all — always, even while busy, so the browser never takes over and opens the file
  });
  dropzone.addEventListener('dragleave', (event) => {
    event.preventDefault();
    if (busy) return;
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) {
      isDragOver = false;
      renderDropzone();
    }
  });
  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
    if (busy) return;
    dragCounter = 0;
    isDragOver = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) handleFileSelected(file);
    else renderDropzone();
  });

  renderDropzone(); // establish idle state

  fileField.appendChild(dropzone);
  fileField.appendChild(fileInput);
  fileField.appendChild(fileErrorEl);
  dialog.appendChild(fileField);

  // ── Footer: Cancel / Upload Image|Video ──
  const footer = createElement('div', { classNames: ['upload-gallery-media-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['upload-gallery-media-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE, () => busy);
  cancelBtn.addEventListener('click', () => {
    if (busy) return;
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['upload-gallery-media-submit-btn'],
    attrs: { type: 'button' },
    text: config.submitLabel,
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE, () => busy);

  /** Reflects `busy` across every interactive element in the dialog — see this file's header for why this dialog (uniquely) needs a busy state at all. */
  function setBusy(next) {
    busy = next;
    cancelBtn.disabled = busy;
    cancelBtn.style.cssText = busy ? CANCEL_BTN_DISABLED_STYLE : CANCEL_BTN_STYLE;
    submitBtn.disabled = busy;
    submitBtn.textContent = busy ? config.busyLabel : config.submitLabel;
    submitBtn.style.cssText = busy ? SUBMIT_BTN_BUSY_STYLE : SUBMIT_BTN_STYLE;
    dropzone.setAttribute('aria-disabled', busy ? 'true' : 'false');
    dropzone.tabIndex = busy ? -1 : 0;
    renderDropzone();
  }

  submitBtn.addEventListener('click', async () => {
    if (busy) return;

    setFileError(null);

    if (!selectedFile) {
      setFileError('Please choose a file to upload.');
      dropzone.focus();
      return;
    }
    if (!isAllowedFileType(selectedFile, extensions)) {
      setFileError(`Unsupported file type. Please choose a ${extensionsDisplay} file.`);
      dropzone.focus();
      return;
    }
    if (selectedFile.size <= 0) {
      setFileError('The selected file is empty.');
      dropzone.focus();
      return;
    }
    if (!isWithinMaxSize(selectedFile, maxSizeBytes)) {
      const maxMb = Math.round(maxSizeBytes / 1024 / 1024);
      setFileError(`File is too large. Maximum allowed is ${maxMb} MB.`);
      dropzone.focus();
      return;
    }

    setBusy(true);
    const shouldClose = onSubmit ? await onSubmit(selectedFile) : true;

    if (shouldClose === false) {
      setBusy(false); // stay open — the caller already surfaced a toast; let the admin retry or pick a different file
      return;
    }

    close();
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus the dropzone once mounted (caller appends `overlay`
  // synchronously right after calling this factory) — same "focus the
  // first field" convention as every other dialog, just this file's
  // first (only) field is the dropzone, not a text input.
  setTimeout(() => dropzone.focus(), 0);

  return overlay;
}

export default createUploadGalleryMediaDialog;

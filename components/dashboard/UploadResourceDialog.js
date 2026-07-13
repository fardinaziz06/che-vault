/**
 * components/dashboard/UploadResourceDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Upload Resource" dialog — Phase 4.2 (Resource Upload System).
 * Opened from components/dashboard/ResourcesPage.js's hub header and
 * components/dashboard/ResourceCategoryPage.js's detail header (both
 * via an `onUpload` callback prop, mirroring `onSelectCategory`); see
 * pages/admin/AdminResourcesPage.js, the controller that owns this
 * dialog's lifecycle, resolves the Academic Year / Semester / Category
 * option lists, and — on a validated submit — calls
 * services/resourceManager.service.js#createResource() (the mock,
 * in-memory Resource Manager service from Phase 4.1) and refreshes
 * whichever panel is on screen so the new resource shows up right
 * away. No backend, no cloud storage, no Supabase — see that file's
 * own header for the full mock-upload flow.
 *
 * Seven fields, per the Phase 4.2 spec: Resource Title, Description,
 * Academic Year, Semester, Subject, Category, and a File Picker with
 * drag & drop. Unlike components/dashboard/AddSemesterDialog.js /
 * AddSubjectDialog.js (which pass raw, unvalidated values straight
 * through — "no validation" by design at their milestone), this
 * dialog DOES validate on submit: Title, Category, Subject, and File
 * are required, and the file's extension must be one of
 * SUPPORTED_RESOURCE_EXTENSIONS below. A failed check shows a short,
 * friendly message under the offending field (plus a red outline) and
 * keeps the dialog open — it does not close or call `onSubmit` until
 * every check passes. "Cancel", the backdrop, and Escape all close
 * without validating or calling `onSubmit`, same as every dialog in
 * this directory.
 *
 * Academic Year and Semester options are resolved by
 * AdminResourcesPage.js from config/academic.config.js's
 * ACADEMIC_STRUCTURE (pure static programme metadata, no network
 * call) and passed in as plain label arrays — same shape as
 * AddSemesterDialog.js's own hardcoded Academic Year list, just
 * sourced from real programme data instead of a placeholder one. This
 * file itself only imports utils/dom.js, utils/validators.js, and
 * utils/formatters.js — all generic, content-agnostic helpers — never
 * config/*.js, models/*.js, or services/*.service.js directly,
 * keeping it content-agnostic like every other file in this
 * directory (see components/dashboard/README.md). Subject has no
 * equivalent static list to draw from — config/academic.config.js's
 * own header says individual subjects "live in Supabase and are
 * managed through the Vault Console at runtime" — so it's a plain
 * text field here rather than a dropdown; nothing in this mock phase
 * needs to match it against a real subjects table yet.
 *
 * Styling is inline, copied from AddSubjectDialog.js / AddSemesterDialog.js
 * (identical overlay/dialog/title/field/footer/button recipes — same
 * reasoning as those files: see AddSemesterDialog.js's own header) so
 * this dialog is visually consistent with the Academic Manager's own
 * Add dialogs, per this phase's spec ("Reuse existing dialogs...
 * Maintain consistency with the Academic Manager"). The handful of
 * new recipes added here — textarea, the drag & drop zone, inline
 * field-error text — reuse the same design tokens (var(--surface),
 * var(--bg3), var(--border2), var(--teal), var(--red), 8-10px control
 * radius) rather than inventing a new visual language.
 *
 * File-type checking is extension-based via
 * utils/validators.js#isAllowedFileType (not File#type/MIME
 * sniffing) — the same reasoning config/storage.config.js already
 * documents for its own (different, Supabase-oriented) allow-list:
 * browsers are inconsistent about populating File#type for office
 * documents. SUPPORTED_RESOURCE_EXTENSIONS below is deliberately its
 * own list rather than reused from config/storage.config.js
 * (ALLOWED_RESOURCE_EXTENSIONS — narrower, no doc/ppt) or
 * config/app.config.js (APP_CONFIG.allowedUploadExtensions — also
 * allows xls/xlsx, which this phase's spec doesn't) — see the
 * constant's own comment below.
 *
 * Mock only: nothing here reads a file's bytes, uploads anything, or
 * talks to a backend. The selected File object is handed to
 * `onSubmit` only so the caller can read its name/size/extension for
 * the mock Resource record.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { isNonEmptyString, isAllowedFileType } from '../../utils/validators.js';
import { formatFileSize, truncate } from '../../utils/formatters.js';

/**
 * Extensions accepted by the mock Resource Upload System, per the
 * Phase 4.2 spec ("Supported file types — PDF, DOC, DOCX, PPT, PPTX,
 * JPG, PNG, ZIP"). 'jpeg' is accepted alongside 'jpg' since they're
 * the same format under a different spelling; everything else matches
 * the spec's list exactly.
 * @readonly
 */
export const SUPPORTED_RESOURCE_EXTENSIONS = Object.freeze([
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'jpg', 'jpeg', 'png', 'zip',
]);

/** Friendly, spec-worded list for the hint text and the "unsupported type" message. */
const SUPPORTED_TYPES_DISPLAY = 'PDF, DOC, DOCX, PPT, PPTX, JPG, PNG, or ZIP';

/** Small per-extension icon for the selected-file preview row. */
const FILE_TYPE_ICONS = Object.freeze({
  pdf: '📕',
  doc: '📝', docx: '📝',
  ppt: '📊', pptx: '📊',
  jpg: '🖼️', jpeg: '🖼️', png: '🖼️',
  zip: '🗜️',
});

function getFileIcon(extension) {
  return FILE_TYPE_ICONS[extension] || '📄';
}

function getExtension(file) {
  return (file?.name?.split('.').pop() || '').toLowerCase();
}

// ── Inline style constants — overlay/dialog/title/fields/footer/
// ── buttons copied 1:1 from AddSubjectDialog.js / AddSemesterDialog.js
// ── so this dialog is visually identical to them. ──────────────────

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
const SELECT_ERROR_STYLE = `${SELECT_STYLE}border-color:var(--red);`;
const TEXTAREA_STYLE = `${CONTROL_BASE_STYLE}font-family:var(--ff-body);resize:vertical;min-height:70px;`;
const TEXTAREA_FOCUS_STYLE = `${TEXTAREA_STYLE}border-color:var(--teal);`;

const ERROR_TEXT_STYLE = 'font-family:var(--ff-body);font-size:12px;color:var(--red);line-height:1.4;';

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;

// Same recipe as AddSubjectDialog.js's submit button — "Upload
// Resource" is this dialog's equivalent primary action.
const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

// ── New recipes: drag & drop zone + file preview row + remove button.
// ── Same token language as everything above (var(--bg3) fill,
// ── var(--border2) idle border, var(--teal) active/valid,
// ── var(--red) error) — see this file's own header. ─────────────────

const DROPZONE_BASE_STYLE = 'display:flex;flex-direction:column;align-items:center;justify-content:center;'
  + 'gap:6px;text-align:center;border-radius:10px;background:var(--bg3);padding:22px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease,border-color 0.15s ease;outline:none;';

const DROPZONE_BORDER_IDLE = 'border:1px dashed var(--border2);';
const DROPZONE_BORDER_DRAGOVER = 'border:1px solid var(--teal);background:rgba(93,202,165,0.1);';
const DROPZONE_BORDER_FILLED = 'border:1px solid rgba(93,202,165,0.35);';
const DROPZONE_BORDER_ERROR = 'border:1px dashed var(--red);';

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

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every dialog in this directory. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. Skipped while the control is showing an error, so the red border wins over the normal focus/idle swap until setError() clears it. */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/**
 * Text input field builder with an inline error slot.
 * @returns {{ field: HTMLElement, control: HTMLInputElement, setError: (message: string|null) => void }}
 */
function createTextField({ id, label, placeholder }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['upload-resource-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['upload-resource-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });

  const errorEl = createElement('p', {
    classNames: ['upload-resource-field-error'],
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

/** Textarea field builder — same shape as createTextField(), no error slot (Description is optional). */
function createTextareaField({ id, label, placeholder }) {
  const field = createElement('div', { classNames: ['upload-resource-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const textarea = createElement('textarea', {
    classNames: ['upload-resource-textarea'],
    attrs: { id, placeholder: placeholder ?? '', rows: '3' },
  });
  applyFocusStyle(textarea, TEXTAREA_STYLE, TEXTAREA_FOCUS_STYLE, () => false);

  field.appendChild(textarea);
  return { field, control: textarea };
}

/**
 * Dropdown field builder with an inline error slot. `placeholder`, if
 * given, is prepended as a disabled first option (used for Category,
 * so "nothing chosen" is a real, detectable state) — Academic Year and
 * Semester omit it and simply default to their first real option,
 * same as AddSemesterDialog.js / AddSubjectDialog.js's own Academic
 * Year / Semester fields.
 * @returns {{ field: HTMLElement, control: HTMLSelectElement, setError?: (message: string|null) => void }}
 */
function createSelectField({ id, label, options, placeholder, withError = false }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['upload-resource-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', {
    classNames: ['upload-resource-select'],
    attrs: withError ? { id, 'aria-describedby': errorId } : { id },
  });

  if (placeholder) {
    select.appendChild(createElement('option', { attrs: { value: '', disabled: '' }, text: placeholder }));
  }
  options.forEach((optionLabel) => {
    select.appendChild(createElement('option', { attrs: { value: optionLabel }, text: optionLabel }));
  });
  if (placeholder) select.value = ''; // belt-and-braces: guarantees the placeholder starts selected

  field.appendChild(select);

  if (!withError) {
    applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE, () => false);
    return { field, control: select };
  }

  const errorEl = createElement('p', {
    classNames: ['upload-resource-field-error'],
    attrs: { id: errorId, style: `${ERROR_TEXT_STYLE}display:none;`, role: 'alert' },
  });

  let invalid = false;
  function setError(message) {
    invalid = Boolean(message);
    errorEl.textContent = message || '';
    errorEl.style.display = message ? 'block' : 'none';
    select.style.cssText = invalid ? SELECT_ERROR_STYLE : SELECT_STYLE;
    if (invalid) select.setAttribute('aria-invalid', 'true');
    else select.removeAttribute('aria-invalid');
  }

  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE, () => invalid);
  select.addEventListener('change', () => { if (invalid) setError(null); });

  field.appendChild(errorEl);
  return { field, control: select, setError };
}

/**
 * @param {{
 *   categoryOptions?: string[],
 *   academicYearOptions?: string[],
 *   semesterOptions?: string[],
 *   presetCategory?: string,
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     title: string, description: string, academicYear: string,
 *     semester: string, subject: string, category: string,
 *     file: File, fileType: string, fileSize: number,
 *   }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="upload-resource-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a validated "Upload
 *   Resource" submit, which additionally calls `onSubmit` with the
 *   collected values (including the raw File object).
 */
export function createUploadResourceDialog({
  categoryOptions = [],
  academicYearOptions = [],
  semesterOptions = [],
  presetCategory,
  onCancel,
  onSubmit,
} = {}) {
  dialogSeq += 1;
  const titleId = `upload-resource-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['upload-resource-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['upload-resource-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Upload Resource' }));

  // ── Fields: Resource Title / Description / Academic Year / Semester
  // ── / Subject / Category / File — in the Phase 4.2 spec's order. ──
  const fieldsWrap = createElement('div', { classNames: ['upload-resource-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const titleField = createTextField({
    id: `upload-resource-title-${dialogSeq}`,
    label: 'Resource Title',
    placeholder: 'e.g. Heat Exchanger Design Notes',
  });
  fieldsWrap.appendChild(titleField.field);

  const descriptionField = createTextareaField({
    id: `upload-resource-description-${dialogSeq}`,
    label: 'Description',
    placeholder: 'Optional notes about this resource…',
  });
  fieldsWrap.appendChild(descriptionField.field);

  // Real programme data (config/academic.config.js#ACADEMIC_STRUCTURE,
  // resolved into plain label arrays by AdminResourcesPage.js), not a
  // hardcoded placeholder list — see this file's own header. No
  // required-validation on this field, same as AddSemesterDialog.js's
  // own Academic Year field.
  const academicYearField = createSelectField({
    id: `upload-resource-academic-year-${dialogSeq}`,
    label: 'Academic Year',
    options: academicYearOptions,
  });
  fieldsWrap.appendChild(academicYearField.field);

  const semesterField = createSelectField({
    id: `upload-resource-semester-${dialogSeq}`,
    label: 'Semester',
    options: semesterOptions,
  });
  fieldsWrap.appendChild(semesterField.field);

  // Free text, not a dropdown — see this file's own header for why
  // (no safe static subject list exists yet; subjects live in
  // Supabase per config/academic.config.js's own header).
  const subjectField = createTextField({
    id: `upload-resource-subject-${dialogSeq}`,
    label: 'Subject',
    placeholder: 'e.g. Fluid Mechanics',
  });
  fieldsWrap.appendChild(subjectField.field);

  const categoryField = createSelectField({
    id: `upload-resource-category-${dialogSeq}`,
    label: 'Category',
    options: categoryOptions,
    placeholder: 'Select a category…',
    withError: true,
  });
  if (presetCategory && categoryOptions.includes(presetCategory)) {
    categoryField.control.value = presetCategory;
  }
  fieldsWrap.appendChild(categoryField.field);

  // ── File field: label + drag & drop zone + inline error ──
  const fileFieldId = `upload-resource-file-${dialogSeq}`;
  const fileLabelId = `${fileFieldId}-label`;
  const fileErrorId = `${fileFieldId}-error`;

  const fileField = createElement('div', { classNames: ['upload-resource-field'], attrs: { style: FIELD_STYLE } });
  fileField.appendChild(createElement('label', { attrs: { id: fileLabelId, style: LABEL_STYLE }, text: 'File' }));

  const fileInput = createElement('input', {
    attrs: {
      id: fileFieldId,
      type: 'file',
      accept: SUPPORTED_RESOURCE_EXTENSIONS.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });

  const dropzone = createElement('div', {
    classNames: ['upload-resource-dropzone'],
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
    classNames: ['upload-resource-field-error'],
    attrs: { id: fileErrorId, style: `${ERROR_TEXT_STYLE}display:none;`, role: 'alert' },
  });

  let selectedFile = null;
  let isDragOver = false;
  let fileErrorMessage = null;

  function renderDropzone() {
    let borderStyle = DROPZONE_BORDER_IDLE;
    if (isDragOver) borderStyle = DROPZONE_BORDER_DRAGOVER;
    else if (fileErrorMessage) borderStyle = DROPZONE_BORDER_ERROR;
    else if (selectedFile) borderStyle = DROPZONE_BORDER_FILLED;
    dropzone.style.cssText = DROPZONE_BASE_STYLE + borderStyle;

    removeChildren(dropzoneContent);

    if (selectedFile) {
      const row = createElement('div', { attrs: { style: FILE_PREVIEW_ROW_STYLE } });
      const ext = getExtension(selectedFile);

      row.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true', style: 'font-size:20px;flex:none;' }, text: getFileIcon(ext) }));

      const info = createElement('div', { attrs: { style: FILE_PREVIEW_INFO_STYLE } });
      info.appendChild(createElement('span', { attrs: { style: FILE_PREVIEW_NAME_STYLE }, text: truncate(selectedFile.name, 42) }));
      info.appendChild(createElement('span', { attrs: { style: FILE_PREVIEW_META_STYLE }, text: formatFileSize(selectedFile.size) }));
      row.appendChild(info);

      const removeBtn = createElement('button', { attrs: { type: 'button', 'aria-label': 'Remove selected file' }, text: '×' });
      applyHoverStyle(removeBtn, FILE_REMOVE_BTN_STYLE, FILE_REMOVE_BTN_HOVER_STYLE);
      removeBtn.addEventListener('click', (event) => {
        event.stopPropagation();
        selectedFile = null;
        fileErrorMessage = null;
        renderDropzone();
      });
      row.appendChild(removeBtn);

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
        text: SUPPORTED_TYPES_DISPLAY,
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
    fileErrorMessage = isAllowedFileType(file, SUPPORTED_RESOURCE_EXTENSIONS)
      ? null
      : `Unsupported file type. Please choose a ${SUPPORTED_TYPES_DISPLAY} file.`;
    renderDropzone();
  }

  // Click (or Enter/Space when focused) opens the native file picker.
  dropzone.addEventListener('click', () => fileInput.click());
  dropzone.addEventListener('keydown', (event) => {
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

  // Drag & drop — the upload area visually responds (border/background
  // swap via renderDropzone()) on dragenter and reverts on dragleave/
  // drop. A counter guards dragleave firing early when the pointer
  // crosses a child element (dropzoneContent, the icon/text) rather
  // than truly leaving the dropzone.
  let dragCounter = 0;

  dropzone.addEventListener('dragenter', (event) => {
    event.preventDefault();
    dragCounter += 1;
    isDragOver = true;
    renderDropzone();
  });
  dropzone.addEventListener('dragover', (event) => {
    event.preventDefault(); // required for 'drop' to fire at all
  });
  dropzone.addEventListener('dragleave', (event) => {
    event.preventDefault();
    dragCounter = Math.max(0, dragCounter - 1);
    if (dragCounter === 0) {
      isDragOver = false;
      renderDropzone();
    }
  });
  dropzone.addEventListener('drop', (event) => {
    event.preventDefault();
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
  fieldsWrap.appendChild(fileField);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Upload Resource ──
  const footer = createElement('div', { classNames: ['upload-resource-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['upload-resource-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['upload-resource-submit-btn'],
    attrs: { type: 'button' },
    text: 'Upload Resource',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);

  submitBtn.addEventListener('click', () => {
    const values = {
      title: titleField.control.value.trim(),
      description: descriptionField.control.value.trim(),
      academicYear: academicYearField.control.value,
      semester: semesterField.control.value,
      subject: subjectField.control.value.trim(),
      category: categoryField.control.value,
    };

    let firstInvalid = null;

    titleField.setError(null);
    categoryField.setError(null);
    subjectField.setError(null);
    setFileError(null);

    if (!isNonEmptyString(values.title)) {
      titleField.setError('Please enter a resource title.');
      firstInvalid = firstInvalid || titleField.control;
    }
    if (!isNonEmptyString(values.category)) {
      categoryField.setError('Please select a category.');
      firstInvalid = firstInvalid || categoryField.control;
    }
    if (!isNonEmptyString(values.subject)) {
      subjectField.setError('Please enter a subject.');
      firstInvalid = firstInvalid || subjectField.control;
    }
    if (!selectedFile) {
      setFileError('Please choose a file to upload.');
      firstInvalid = firstInvalid || dropzone;
    } else if (!isAllowedFileType(selectedFile, SUPPORTED_RESOURCE_EXTENSIONS)) {
      setFileError(`Unsupported file type. Please choose a ${SUPPORTED_TYPES_DISPLAY} file.`);
      firstInvalid = firstInvalid || dropzone;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return; // stay open — no onSubmit, nothing saved
    }

    close();
    onSubmit?.({
      ...values,
      file: selectedFile,
      fileType: getExtension(selectedFile),
      fileSize: selectedFile.size,
    });
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus the first field once mounted (caller appends `overlay`
  // synchronously right after calling this factory).
  setTimeout(() => titleField.control.focus(), 0);

  return overlay;
}

export default createUploadResourceDialog;

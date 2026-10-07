/**
 * components/dashboard/UploadResourceDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Upload Resource" / "Edit Resource" dialog — one file, both modes,
 * the same `mode`/`initialValues` shape TeacherFormDialog.js already
 * established for Add/Edit Teacher. Opened from components/dashboard/
 * ResourcesPage.js's hub header and ResourceCategoryPage.js's detail
 * header (create, via `onUpload`) and now also from a resource row's
 * new "Edit" button (edit, via `onEditResource` —
 * ResourceCategoryPage.js's createResourceListItem()); see
 * pages/admin/AdminResourcesPage.js, the controller that owns this
 * dialog's lifecycle, resolves the real Category / Academic Year / Semester /
 * Folder catalog and academic metadata, and on a validated submit either
 * uploads the file + creates the resource row (create) or updates the
 * resource's metadata/URL (and, if a new file was picked, replaces
 * the stored file too — edit), refreshing whichever panel is on
 * screen so the change shows up right away.
 *
 * FEATURE 2 (Optional External URL) added the External URL field
 * (last, after File — matching that feature's own field-order
 * example) and made File itself optional: a resource now needs a
 * file, a URL, or both, mirroring
 * resource.service.js#createResource()'s own relaxed requirement and
 * 022_folder_nav_external_url_hod.sql's resources_has_content check.
 * In edit mode the File dropzone always starts empty regardless of
 * whether the resource already has a file — "leave it empty to keep
 * the current file" (the hint text says so when there is one),
 * picking a new file means *replace*. There's deliberately no
 * separate "remove the file" affordance (not asked for by the
 * feature brief, which only requires adding/editing/removing the
 * *URL* — see this file's own onSubmit()): AdminResourcesPage.js only
 * ever calls storage.service.js#replaceResourceFile() when `file` is
 * present in the submitted values, and otherwise leaves whatever file
 * the resource already had untouched.
 *
 * Migration 026: the Vault is folder-first. Category, Academic Year,
 * Semester, and Folder are the navigation/location fields; Subject is an
 * optional metadata select. The caller passes the real academic structure
 * plus a folder catalog once, and this component filters those local data
 * sets without introducing per-select network calls. Category is backed by
 * real category UUIDs (not display labels). Edit mode resolves the existing
 * resource folder and optional Subject independently.
 *
 * Required location fields: Category, Academic Year, Semester. Folder is optional;
 * Subject is optional. A resource still needs a File, an External URL, or
 * both (Description stays optional). A failed check shows a short, friendly
 * message under the offending field (plus a red outline) and keeps the
 * dialog open — it does not close or call `onSubmit` until every required
 * check passes. After validation, the dialog remains open while the controller
 * performs the async Storage/database operation and closes only after success.
 * Cancel, backdrop, and Escape close normally before submission starts.
 *
 * This file still imports no config/*.js, models/*.js, or
 * services/*.service.js directly — content-agnostic, like every other
 * file in this directory (see components/dashboard/README.md).
 * `allowedExtensions`/`allowedExtensionsDisplay` (new, both optional)
 * are threaded down from AdminResourcesPage.js, which resolves them
 * from config/storage.config.js#ALLOWED_RESOURCE_EXTENSIONS — the
 * single canonical file-type list as of this milestone's §2.3
 * consolidation — the same "controller resolves it, this file just
 * renders it" pattern already used for Academic Year/Semester/Subject/
 * Category. SUPPORTED_RESOURCE_EXTENSIONS below is now that same
 * canonical 11-item list too, kept only as the default when a caller
 * omits the prop.
 *
 * Styling is inline, copied from AddSubjectDialog.js / AddSemesterDialog.js
 * (identical overlay/dialog/title/field/footer/button recipes — same
 * reasoning as those files: see AddSemesterDialog.js's own header) so
 * this dialog is visually consistent with the Academic Manager's own
 * Add dialogs. The handful of extra recipes here — textarea, the drag
 * & drop zone, inline field-error text — reuse the same design tokens
 * (var(--surface), var(--bg3), var(--border2), var(--teal), var(--red),
 * 8-10px control radius) rather than inventing a new visual language.
 * The External URL field reuses createTextField() as-is — a plain
 * text input, no new recipe needed.
 *
 * File-type checking is extension-based via
 * utils/validators.js#isAllowedFileType (not File#type/MIME
 * sniffing) — browsers are inconsistent about populating File#type
 * for office documents. External URL checking reuses
 * utils/validators.js#isValidUrl() (already written for the Gallery
 * link dialog — see that function's own doc comment), not a new
 * hand-rolled check.
 *
 * The selected File object (when one was picked) is handed to
 * `onSubmit` so the caller can pass it straight to
 * storage.service.js#uploadResourceFile() (create) or
 * replaceResourceFile() (edit); this file itself never reads the
 * file's bytes or uploads anything.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { isNonEmptyString, isAllowedFileType, isValidUrl } from '../../utils/validators.js';
import { formatFileSize, truncate } from '../../utils/formatters.js';
import { getYearDisplayLabel, getSemesterDisplayLabel } from '../../config/academic.config.js';

/**
 * Default file-type allow-list, used only when a caller doesn't pass
 * `allowedExtensions` — see this file's header. Kept in sync with
 * config/storage.config.js#ALLOWED_RESOURCE_EXTENSIONS (the real,
 * canonical list) as of Milestone 3.3's §2.3 consolidation; previously
 * its own narrower, independently-hardcoded 9-item list (no xls/xlsx).
 * @readonly
 */
export const SUPPORTED_RESOURCE_EXTENSIONS = Object.freeze([
  'pdf', 'doc', 'docx', 'ppt', 'pptx', 'xls', 'xlsx', 'zip', 'jpg', 'jpeg', 'png',
]);

/** Friendly, default list for the hint text and the "unsupported type" message — overridden by `allowedExtensionsDisplay` when a caller passes one. */
const DEFAULT_TYPES_DISPLAY = 'PDF, DOC, DOCX, PPT, PPTX, XLS, XLSX, JPG, PNG, or ZIP';

/** Small per-extension icon for the selected-file preview row. */
const FILE_TYPE_ICONS = Object.freeze({
  pdf: '📕',
  doc: '📝', docx: '📝',
  ppt: '📊', pptx: '📊',
  xls: '📈', xlsx: '📈',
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
const SUBMIT_STATUS_STYLE = 'font-family:var(--ff-body);font-size:12px;color:var(--red);line-height:1.45;margin:0;';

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
  options.forEach((option) => {
    const value = typeof option === 'string' ? option : option.value;
    const label = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value }, text: label }));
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
 * Replaces a dependent select's options in place for the Academic Year →
 * Semester cascade. Folder options are populated from the folder catalog
 * after Category/Year/Semester are selected.
 * below. Always re-adds `placeholder` as option 0 (unlike
 * ResourceToolbar.js's own setSelectOptions(), this cascade always
 * wants an explicit "nothing chosen yet yet" state after a parent
 * changes, never a carried-over selection from the previous parent).
 */
function repopulateSelect(select, options, placeholder) {
  removeChildren(select);
  select.appendChild(createElement('option', { attrs: { value: '', disabled: '' }, text: placeholder }));
  options.forEach((option) => {
    select.appendChild(createElement('option', { attrs: { value: option.value }, text: option.label }));
  });
  select.value = '';
  select.disabled = options.length === 0;
}

/**
 * Legacy helper retained for callers that need to locate a Subject's
 * academic context. The new Vault location itself is resolved from the
 * resource's folder, not from this Subject relationship.
 * @param {object[]} academicStructure
 * @param {string} subjectId
 * @returns {{ year: object, semester: object } | null}
 */
function findYearAndSemesterForSubject(academicStructure, subjectId) {
  for (const year of academicStructure) {
    const semester = (year.semesters ?? []).find((s) => (s.subjects ?? []).some((subject) => subject.id === subjectId));
    if (semester) return { year, semester };
  }
  return null;
}

/**
 * @param {{
 *   categoryOptions?: { value: string, label: string, slug?: string }[],
 *   academicStructure?: object[],
 *     // AcademicYear[] as returned by academic.service.js#getFullAcademicStructure().
 *   folderCatalog?: object[],
 *     // resource_folders rows; the dialog filters these by Category / Year / Semester.
 *   presetCategorySlug?: string,
 *   onNewFolder?: (context: { categoryId: string, academicYearId: string, semesterId: string, parentFolderId?: string|null }) => Promise<object|null>|object|null,
 *   mode?: 'create'|'edit',
 *   initialValues?: {
 *     title?: string, description?: string, categoryId?: string, folderId?: string, subjectId?: string,
 *     academicYearId?: string, semesterId?: string, labSectionId?: string,
 *     externalUrl?: string, fileName?: string, fileSize?: number,
 *   },
 *     // FEATURE 2 / edit mode only — ignored when mode is 'create'.
 *     // fileName/fileSize (an existing resource's current file, if
 *     // any) are shown as a hint only ("leave empty to keep the
 *     // current file") — see this file's header for why the dropzone
 *     // itself always starts empty in edit mode rather than
 *     // pre-filled as though that file had just been picked.
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     title: string, description: string, subjectId?: string|null, categoryId: string,
 *     academicYearId: string, semesterId: string, folderId: string, labSectionId?: string|null,
 *     externalUrl: string|null,
 *     file?: File, fileType?: string, fileSize?: number,
 *   }) => void,
 *     // `file`/`fileType`/`fileSize` are present only when a file was
 *     // actually picked — omitted (not merely empty) otherwise, so
 *     // the caller can tell "no change" apart from "clear the file"
 *     // (a distinction this dialog doesn't offer — see header).
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="upload-resource-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a validated submit,
 *   which additionally calls `onSubmit` with the collected values.
 */
export function createUploadResourceDialog({
  categoryOptions = [],
  academicStructure = [],
  folderCatalog = [],
  presetCategorySlug,
  onNewFolder,
  allowedExtensions = SUPPORTED_RESOURCE_EXTENSIONS,
  allowedExtensionsDisplay = DEFAULT_TYPES_DISPLAY,
  mode = 'create',
  initialValues = {},
  onCancel,
  onSubmit,
} = {}) {
  const isEdit = mode === 'edit';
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
    if (event.target === overlay && !isSubmitting) {
      close();
      onCancel?.();
    }
  });

  // Escape closes, same as Cancel. Kept scoped to the dialog element
  // (not `document`) so there's no global listener to leak if this
  // panel is torn down while open.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !isSubmitting) {
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: isEdit ? 'Edit Resource' : 'Upload Resource' }));

  // ── Fields: Resource Title / Description / Academic Year / Semester
  // ── / Subject / Category / File / External URL. ──
  const fieldsWrap = createElement('div', { classNames: ['upload-resource-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const titleField = createTextField({
    id: `upload-resource-title-${dialogSeq}`,
    label: 'Resource Title',
    placeholder: 'e.g. Heat Exchanger Design Notes',
  });
  if (isEdit && initialValues.title) titleField.control.value = initialValues.title;
  fieldsWrap.appendChild(titleField.field);

  const descriptionField = createTextareaField({
    id: `upload-resource-description-${dialogSeq}`,
    label: 'Description',
    placeholder: 'Optional notes about this resource…',
  });
  if (isEdit && initialValues.description) descriptionField.control.value = initialValues.description;
  fieldsWrap.appendChild(descriptionField.field);

  // ── Category / Academic Year / Semester / Folder / Subject ──
  // Category is now the root of Vault navigation. Folder is optional;
  // Subject remains optional metadata and never controls the hierarchy.
  const categoryField = createSelectField({
    id: `upload-resource-category-${dialogSeq}`,
    label: 'Category',
    options: categoryOptions,
    placeholder: 'Select a category…',
    withError: true,
  });
  if (isEdit && initialValues.categoryId) categoryField.control.value = initialValues.categoryId;
  else if (presetCategorySlug) {
    const preset = categoryOptions.find((option) => option.slug === presetCategorySlug);
    if (preset) categoryField.control.value = preset.value;
  }
  fieldsWrap.appendChild(categoryField.field);

  const academicYearField = createSelectField({
    id: `upload-resource-academic-year-${dialogSeq}`,
    label: 'Academic Year',
    options: academicStructure.map((year) => ({
      value: year.id,
      label: getYearDisplayLabel(year.year_number),
    })),
  });
  fieldsWrap.appendChild(academicYearField.field);

  const semesterField = createSelectField({
    id: `upload-resource-semester-${dialogSeq}`,
    label: 'Semester',
    options: [],
  });
  fieldsWrap.appendChild(semesterField.field);

  const labSectionField = createSelectField({
    id: `upload-resource-lab-section-${dialogSeq}`,
    label: 'Lab Section',
    options: [],
    placeholder: 'Select a Lab section…',
    withError: true,
  });
  fieldsWrap.appendChild(labSectionField.field);

  const folderFieldWrap = createElement('div', { classNames: ['upload-resource-field'], attrs: { style: FIELD_STYLE } });
  const folderLabelRow = createElement('div', { attrs: { style: 'display:flex;align-items:center;justify-content:space-between;gap:10px;' } });
  folderLabelRow.appendChild(createElement('label', {
    attrs: { for: `upload-resource-folder-${dialogSeq}`, style: LABEL_STYLE },
    text: 'Folder',
  }));
  const newFolderBtn = createElement('button', {
    type: 'button',
  });
  newFolderBtn.textContent = '+ New Folder';
  newFolderBtn.style.cssText = 'font-family:var(--ff-body);font-size:12px;font-weight:600;color:var(--teal);background:transparent;border:0;cursor:pointer;padding:2px 0;';
  folderLabelRow.appendChild(newFolderBtn);
  folderFieldWrap.appendChild(folderLabelRow);

  const folderSelect = createElement('select', {
    classNames: ['upload-resource-select'],
    attrs: { id: `upload-resource-folder-${dialogSeq}`, 'aria-describedby': `upload-resource-folder-${dialogSeq}-error` },
  });
  const folderErrorEl = createElement('p', {
    classNames: ['upload-resource-field-error'],
    attrs: { id: `upload-resource-folder-${dialogSeq}-error`, style: `${ERROR_TEXT_STYLE}display:none;`, role: 'alert' },
  });
  let folderInvalid = false;
  const setFolderError = (message) => {
    folderInvalid = Boolean(message);
    folderErrorEl.textContent = message || '';
    folderErrorEl.style.display = message ? 'block' : 'none';
    folderSelect.style.cssText = folderInvalid ? SELECT_ERROR_STYLE : SELECT_STYLE;
    if (folderInvalid) folderSelect.setAttribute('aria-invalid', 'true');
    else folderSelect.removeAttribute('aria-invalid');
  };
  applyFocusStyle(folderSelect, SELECT_STYLE, SELECT_FOCUS_STYLE, () => folderInvalid);
  folderSelect.addEventListener('change', () => { if (folderInvalid) setFolderError(null); });
  folderFieldWrap.appendChild(folderSelect);
  folderFieldWrap.appendChild(folderErrorEl);
  fieldsWrap.appendChild(folderFieldWrap);

  const subjectField = createSelectField({
    id: `upload-resource-subject-${dialogSeq}`,
    label: 'Subject (optional)',
    options: [{ value: '', label: '— No subject metadata —' }],
  });
  fieldsWrap.appendChild(subjectField.field);

  const activeFolderOptions = () => {
    const categoryId = categoryField.control.value;
    const academicYearId = academicYearField.control.value;
    const semesterId = semesterField.control.value;
    const labSectionId = labSectionField.control.value || null;
    const category = categoryOptions.find((c) => c.value === categoryId);
    if (!categoryId || !academicYearId || !semesterId) return [];

    const candidates = folderCatalog.filter((folder) =>
      !folder.is_system_folder
      && folder.category_id === categoryId
      && folder.academic_year_id === academicYearId
      && folder.semester_id === semesterId
    );

    const isUnderLabSection = (folder) => {
      if (category?.slug !== 'lab') return true;
      if (!labSectionId) return false;
      let current = folder;
      const seen = new Set();
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if (current.parent_folder_id === labSectionId) return true;
        current = folderCatalog.find((candidate) => candidate.id === current.parent_folder_id);
      }
      return false;
    };

    const getLabel = (folder) => {
      const parts = [];
      let current = folder;
      const seen = new Set();
      while (current && !seen.has(current.id)) {
        seen.add(current.id);
        if (!current.is_system_folder) parts.unshift(current.name);
        current = folderCatalog.find((candidate) => candidate.id === current.parent_folder_id);
      }
      return parts.join(' / ');
    };

    return candidates
      .filter((folder) => category?.slug === 'lab' ? isUnderLabSection(folder) : folder.parent_folder_id === null || candidates.some((candidate) => candidate.id === folder.parent_folder_id))
      .sort((a, b) => getLabel(a).localeCompare(getLabel(b)));
  };

  function populateLabSections() {
    const category = categoryOptions.find((c) => c.value === categoryField.control.value);
    removeChildren(labSectionField.control);
    if (category?.slug !== 'lab') {
      labSectionField.field.style.display = 'none';
      labSectionField.control.value = '';
      return;
    }
    labSectionField.field.style.display = '';
    labSectionField.control.appendChild(createElement('option', { attrs: { value: '', disabled: '' }, text: 'Select a Lab section…' }));
    folderCatalog.filter((folder) => folder.is_system_folder && folder.category_id === category.value)
      .sort((a, b) => a.name.localeCompare(b.name))
      .forEach((folder) => labSectionField.control.appendChild(createElement('option', { attrs: { value: folder.id }, text: folder.name })));

    if (initialValues.labSectionId) labSectionField.control.value = initialValues.labSectionId;
  }

  function populateSemesters(yearId) {
    const year = academicStructure.find((entry) => entry.id === yearId);
    repopulateSelect(semesterField.control, (year?.semesters ?? []).map((semester) => ({
      value: semester.id,
      label: getSemesterDisplayLabel({ ...semester, yearNumber: year?.year_number }),
    })), 'No semesters for this year');
    semesterField.control.disabled = !(year?.semesters?.length);
  }

  function populateFolders(preferredFolderId = null) {
    removeChildren(folderSelect);
    const folders = activeFolderOptions();
    folderSelect.appendChild(createElement('option', { attrs: { value: '' }, text: 'No folder — place directly here' }));
    folders.forEach((folder) => folderSelect.appendChild(createElement('option', { attrs: { value: folder.id }, text: (() => { const path = []; let current = folder; const seen = new Set(); while (current && !seen.has(current.id)) { seen.add(current.id); if (!current.is_system_folder) path.unshift(current.name); current = folderCatalog.find((candidate) => candidate.id === current.parent_folder_id); } return path.join(' / '); })() })));
    folderSelect.disabled = false;
    if (preferredFolderId && folders.some((folder) => folder.id === preferredFolderId)) folderSelect.value = preferredFolderId;
    else if (folders.length === 1) folderSelect.value = folders[0].id;
  }

  function populateSubjects() {
    const year = academicStructure.find((entry) => entry.id === academicYearField.control.value);
    const semester = year?.semesters?.find((entry) => entry.id === semesterField.control.value);
    const subjectOptions = [
      { value: '', label: '— No subject metadata —' },
      ...((semester?.subjects ?? []).filter((subject) => subject.is_active || subject.id === initialValues.subjectId).map((subject) => ({
        value: subject.id,
        label: subject.subject_code ? `${subject.subject_code} — ${subject.name}` : subject.name,
      }))),
    ];
    repopulateSelect(subjectField.control, subjectOptions.slice(1), '— No subject metadata —');
    subjectField.control.insertBefore(createElement('option', { attrs: { value: '' }, text: '— No subject metadata —' }), subjectField.control.firstChild);
    subjectField.control.value = initialValues.subjectId || '';
  }

  function refreshFolderCascade(preferredFolderId = initialValues.folderId || null) {
    populateLabSections();
    populateFolders(preferredFolderId);
    populateSubjects();
  }

  // Initial cascade: academic year → semester → folder/subject.
  const initialYearId = initialValues.academicYearId || academicStructure[0]?.id || '';
  if (initialYearId) academicYearField.control.value = initialYearId;
  populateSemesters(academicYearField.control.value);
  const initialYear = academicStructure.find((entry) => entry.id === academicYearField.control.value);
  const initialSemesterId = initialValues.semesterId || initialYear?.semesters?.[0]?.id || '';
  if (initialSemesterId) semesterField.control.value = initialSemesterId;
  refreshFolderCascade(initialValues.folderId || null);

  academicYearField.control.addEventListener('change', () => {
    populateSemesters(academicYearField.control.value);
    refreshFolderCascade(null);
  });
  semesterField.control.addEventListener('change', () => refreshFolderCascade(null));
  categoryField.control.addEventListener('change', () => refreshFolderCascade(null));
  labSectionField.control.addEventListener('change', () => populateFolders(null));

  newFolderBtn.addEventListener('click', async () => {
    if (!categoryField.control.value || !academicYearField.control.value || !semesterField.control.value) {
      setFolderError('Select a category, academic year, and semester first.');
      return;
    }
    const folder = await onNewFolder?.({
      categoryId: categoryField.control.value,
      academicYearId: academicYearField.control.value,
      semesterId: semesterField.control.value,
      parentFolderId: labSectionField.control.value || null,
    });
    if (folder?.id) {
      // The controller owns the shared folder catalog. It upserts the newly
      // created/reused row before resolving this callback, so the dialog
      // must not append it a second time here.
      refreshFolderCascade(folder.id);
      folderSelect.value = folder.id;
      setFolderError(null);
    }
  });

  // ── File field: label + drag & drop zone + inline error ──
  // FEATURE 2: File is no longer strictly required — a resource can
  // be URL-only (see the External URL field below) — so the label and
  // idle hint both say "optional" rather than implying it's mandatory.
  // hasExistingFile (edit mode only) additionally hints that leaving
  // this empty keeps whatever file the resource already has, rather
  // than implying "no file at all" — see this file's header for why
  // there's no separate "remove file" affordance.
  const hasExistingFile = isEdit && Boolean(initialValues.fileName);
  const fileFieldId = `upload-resource-file-${dialogSeq}`;
  const fileLabelId = `${fileFieldId}-label`;
  const fileErrorId = `${fileFieldId}-error`;

  const fileField = createElement('div', { classNames: ['upload-resource-field'], attrs: { style: FIELD_STYLE } });
  fileField.appendChild(createElement('label', {
    attrs: { id: fileLabelId, style: LABEL_STYLE },
    text: hasExistingFile ? 'File (optional — replaces the current file)' : 'File (optional if an External URL is provided)',
  }));

  const fileInput = createElement('input', {
    attrs: {
      id: fileFieldId,
      type: 'file',
      accept: allowedExtensions.map((ext) => `.${ext}`).join(','),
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
  let isSubmitting = false;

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
        text: isDragOver
          ? 'Drop your file here'
          : (hasExistingFile ? 'Drag & drop a replacement file here, or click to browse' : 'Drag & drop a file here, or click to browse'),
      }));
      dropzoneContent.appendChild(createElement('p', {
        attrs: { style: `${DROPZONE_HINT_STYLE}margin:0;` },
        text: hasExistingFile
          ? `Leave empty to keep the current file: ${initialValues.fileName}`
          : allowedExtensionsDisplay,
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
    fileErrorMessage = isAllowedFileType(file, allowedExtensions)
      ? null
      : `Unsupported file type. Please choose a ${allowedExtensionsDisplay} file.`;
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

  // ── External URL (FEATURE 2 — Optional External URL) ──
  // Plain text field, no new recipe — createTextField() already gives
  // it label/input/inline-error exactly like Resource Title. Sits
  // last, after File, per that feature's own field-order example.
  const urlField = createTextField({
    id: `upload-resource-external-url-${dialogSeq}`,
    label: 'External URL (optional)',
    placeholder: 'e.g. https://youtube.com/watch?v=…',
  });
  if (isEdit && initialValues.externalUrl) urlField.control.value = initialValues.externalUrl;
  fieldsWrap.appendChild(urlField.field);

  dialog.appendChild(fieldsWrap);

  // ── Submission status + Footer: Cancel / Upload Resource ──
  // The dialog stays open while the page controller performs the async
  // Storage + database work. It closes only after the controller returns
  // a successful ServiceResponse (or no failure response at all).
  const submitStatusEl = createElement('p', {
    classNames: ['upload-resource-submit-status'],
    attrs: { style: `${SUBMIT_STATUS_STYLE}display:none;`, role: 'alert' },
  });

  const setSubmitStatus = (message) => {
    submitStatusEl.textContent = message || '';
    submitStatusEl.style.display = message ? 'block' : 'none';
  };

  const footer = createElement('div', { classNames: ['upload-resource-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['upload-resource-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);

  const setSubmitting = (value) => {
    isSubmitting = Boolean(value);
    cancelBtn.disabled = isSubmitting;
    submitBtn.disabled = isSubmitting;
    submitBtn.textContent = isSubmitting
      ? (isEdit ? 'Saving…' : 'Uploading…')
      : (isEdit ? 'Save Changes' : 'Upload Resource');
    submitBtn.style.opacity = isSubmitting ? '0.7' : '';
    submitBtn.style.cursor = isSubmitting ? 'wait' : 'pointer';
  };

  cancelBtn.addEventListener('click', () => {
    if (isSubmitting) return;
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['upload-resource-submit-btn'],
    attrs: { type: 'button' },
    text: isEdit ? 'Save Changes' : 'Upload Resource',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);

  submitBtn.addEventListener('click', async () => {
    if (isSubmitting) return;

    const urlValue = urlField.control.value.trim();
    const category = categoryOptions.find((option) => option.value === categoryField.control.value);
    const values = {
      title: titleField.control.value.trim(),
      description: descriptionField.control.value.trim(),
      subjectId: subjectField.control.value || null,
      categoryId: categoryField.control.value,
      academicYearId: academicYearField.control.value,
      semesterId: semesterField.control.value,
      labSectionId: category?.slug === 'lab' ? (labSectionField.control.value || null) : null,
      folderId: folderSelect.value,
      externalUrl: urlValue || null,
    };

    let firstInvalid = null;

    titleField.setError(null);
    categoryField.setError(null);
    labSectionField.setError?.(null);
    setFolderError(null);
    urlField.setError(null);
    setFileError(null);
    setSubmitStatus(null);

    if (!isNonEmptyString(values.title)) {
      titleField.setError('Please enter a resource title.');
      firstInvalid = firstInvalid || titleField.control;
    }
    if (!isNonEmptyString(values.categoryId)) {
      categoryField.setError('Please select a category.');
      firstInvalid = firstInvalid || categoryField.control;
    }
    if (!isNonEmptyString(values.academicYearId)) {
      firstInvalid = firstInvalid || academicYearField.control;
    }
    if (!isNonEmptyString(values.semesterId)) {
      firstInvalid = firstInvalid || semesterField.control;
    }
    if (category?.slug === 'lab' && !isNonEmptyString(values.labSectionId)) {
      labSectionField.setError('Please select a Lab section.');
      firstInvalid = firstInvalid || labSectionField.control;
    }
    // Folder is intentionally optional. A resource may live directly at the
    // selected academic year/semester (or Lab section) without a custom folder.

    // FEATURE 2: File is checked for format only when one was actually
    // picked. A resource still needs a file, a URL, or both.
    if (selectedFile && !isAllowedFileType(selectedFile, allowedExtensions)) {
      setFileError(`Unsupported file type. Please choose a ${allowedExtensionsDisplay} file.`);
      firstInvalid = firstInvalid || dropzone;
    }
    if (urlValue && !isValidUrl(urlValue)) {
      urlField.setError('Enter a valid link starting with http:// or https://.');
      firstInvalid = firstInvalid || urlField.control;
    }
    if (!selectedFile && !hasExistingFile && !values.externalUrl) {
      setFileError('Provide a file, an external URL, or both.');
      firstInvalid = firstInvalid || dropzone;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return; // stay open — no onSubmit, nothing saved
    }

    setSubmitting(true);

    try {
      const result = await onSubmit?.({
        ...values,
        ...(selectedFile ? { file: selectedFile, fileType: getExtension(selectedFile), fileSize: selectedFile.size } : {}),
      });

      // Page controllers return the normal ServiceResponse shape. A failure
      // is surfaced inside the dialog and the dialog remains open so the
      // admin can correct/retry instead of losing the form state.
      if (result && result.success === false) {
        setSubmitStatus(result.error || 'The resource could not be saved. Please try again.');
        return;
      }

      // Only successful completion reaches this point.
      close();
    } catch (error) {
      const message = error?.message || 'The resource could not be uploaded. Please try again.';
      setSubmitStatus(message);
    } finally {
      setSubmitting(false);
    }
  });

  // Keep the status immediately above the action row so failures stay tied
  // to the form even when the app-wide notification also reports them.
  dialog.appendChild(submitStatusEl);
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

/**
 * components/dashboard/AlumniFormDialog.js
 * ─────────────────────────────────────────────────────────────────
 * Add/Edit Alumni dialog. Opened by pages/admin/AdminAlumniPage.js for
 * both "+ Add Alumni" and a row's "Edit" — one dialog with a `mode`
 * prop, the same shape as components/dashboard/TeacherFormDialog.js
 * (which this deliberately mirrors: same overlay/dialog shell, same
 * shared `.admin-input` / `.admin-select` / `.admin-btn` classes, same
 * "the dialog only stages, the page performs and owns rollback" split
 * for the photo, same `onSubmit` → `false` keeps-it-open contract).
 *
 * Content-agnostic in the way every dialog here is: data + callbacks in
 * as props, no services/*.service.js import. The batch/graduation-year
 * bounds come in as `yearRange` (the service owns them). Validation
 * here is the light client-side check only — the required fields and
 * the year range; services/alumni.service.js#createAlumni()/
 * updateAlumni() repeat it and additionally validate/normalise the
 * profile link (defence in depth, not a replacement).
 *
 * The Photo field only STAGES a File (or a removal) in memory — nothing
 * uploads to Storage from here. AdminAlumniPage.js reads it back
 * through `values.photo` and performs the upload, the row write and
 * any rollback. It is its own copy (own `alumni-photo-*` classes in
 * styles/pages/admin.css) rather than reuse of the teacher/student
 * photo fields — the "each feature keeps its own copy" precedent
 * StudentPhotoField.js already follows — so the three can change
 * independently.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { isAllowedFileType, isWithinMaxSize } from '../../utils/validators.js';
import { ALLOWED_ALUMNI_PHOTO_EXTENSIONS, MAX_ALUMNI_PHOTO_FILE_BYTES } from '../../config/storage.config.js';

let dialogSeq = 0; // unique id suffix per dialog instance

const LABEL_STYLE = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);';
const FIELD_STYLE = 'display:flex;flex-direction:column;gap:6px;min-width:0;';

function createInputField({ id, label, placeholder, type = 'text', value = '', maxlength, required = false, attrs = {} }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: required ? `${label} *` : label }));
  const inputAttrs = { id, type, placeholder: placeholder ?? '', value, ...attrs };
  if (maxlength) inputAttrs.maxlength = String(maxlength);
  const input = createElement('input', { classNames: ['admin-input'], attrs: inputAttrs });
  field.appendChild(input);
  return { field, control: input };
}

function createTextareaField({ id, label, placeholder, value = '', rows = 3, maxlength }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));
  const textarea = createElement('textarea', {
    classNames: ['admin-input'],
    attrs: {
      id, rows: String(rows), placeholder: placeholder ?? '', maxlength: String(maxlength ?? 1000),
      style: 'resize:vertical;font-family:inherit;line-height:1.5;',
    },
  });
  textarea.value = value; // .value, not an attribute: keeps line breaks and works for edits
  field.appendChild(textarea);
  return { field, control: textarea };
}

function createSelectField({ id, label, options, value }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));
  const select = createElement('select', { classNames: ['admin-select'], attrs: { id } });
  options.forEach((option) => {
    const attrs = { value: option };
    if (option === value) attrs.selected = '';
    select.appendChild(createElement('option', { attrs, text: option }));
  });
  field.appendChild(select);
  return { field, control: select };
}

/** Two short fields side by side; collapses to one column on a narrow dialog (auto-fit). */
function createFieldRow(...fields) {
  const row = createElement('div', {
    attrs: { style: 'display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:16px;' },
  });
  fields.forEach((f) => row.appendChild(f.field));
  return row;
}

/**
 * The Photo field — staged-upload shape identical to TeacherFormDialog's
 * createTeacherPhotoField() (see its doc comment for the accessibility
 * reasoning: a single full-cover <button> when empty; a plain <div> with
 * two sibling <button>s when filled). Nothing uploads here.
 *
 * @returns {{
 *   field: HTMLElement,
 *   getStage: () => { mode: 'unchanged'|'new'|'removed', file?: File, previewUrl?: string },
 *   setDisabled: (disabled: boolean) => void,
 *   destroy: () => void,
 * }}
 */
function createAlumniPhotoField({ id, initialUrl, name }) {
  let stage = { mode: 'unchanged' };
  let objectUrl = null; // revoked on every stage change / destroy() to avoid leaking blob URLs

  const wrap = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  wrap.appendChild(createElement('label', { attrs: { id: `${id}-label`, style: LABEL_STYLE }, text: 'Photo' }));

  const box = createElement('div', { classNames: ['alumni-photo-box'] });
  const fileInput = createElement('input', {
    attrs: {
      type: 'file',
      accept: ALLOWED_ALUMNI_PHOTO_EXTENSIONS.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });
  const errorEl = createElement('p', { classNames: ['alumni-photo-error'], attrs: { role: 'alert' } });
  wrap.appendChild(box);
  wrap.appendChild(fileInput);
  wrap.appendChild(errorEl);

  function activeUrl() {
    if (stage.mode === 'new') return stage.previewUrl;
    if (stage.mode === 'removed') return null;
    return initialUrl || null;
  }

  function render() {
    removeChildren(box);
    errorEl.textContent = '';
    const url = activeUrl();
    box.classList.toggle('alumni-photo-box--filled', Boolean(url));

    if (url) {
      box.appendChild(createElement('img', {
        classNames: ['alumni-photo-preview'],
        attrs: { src: url, alt: name ? `Photo of ${name}` : 'Alumni photo preview' },
      }));
      const actions = createElement('div', { classNames: ['alumni-photo-actions'] });
      const replaceBtn = createElement('button', {
        classNames: ['alumni-photo-action'],
        attrs: { type: 'button', 'aria-describedby': `${id}-label` },
        text: 'Replace',
      });
      replaceBtn.addEventListener('click', () => fileInput.click());
      const removeBtn = createElement('button', {
        classNames: ['alumni-photo-action', 'alumni-photo-action--danger'],
        attrs: { type: 'button', 'aria-describedby': `${id}-label` },
        text: 'Remove',
      });
      removeBtn.addEventListener('click', () => setStage({ mode: 'removed' }));
      actions.appendChild(replaceBtn);
      actions.appendChild(removeBtn);
      box.appendChild(actions);
    } else {
      const trigger = createElement('button', {
        classNames: ['alumni-photo-trigger'],
        attrs: { type: 'button', id, 'aria-describedby': `${id}-label` },
      });
      trigger.appendChild(createElement('span', { classNames: ['alumni-photo-icon'], attrs: { 'aria-hidden': 'true' }, text: '👤' }));
      trigger.appendChild(createElement('span', {
        classNames: ['alumni-photo-note'],
        text: stage.mode === 'removed' ? 'Will be removed when you save' : 'Click to upload',
      }));
      trigger.addEventListener('click', () => fileInput.click());
      box.appendChild(trigger);
    }
  }

  function setStage(next) {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    stage = next;
    if (stage.mode === 'new') objectUrl = stage.previewUrl;
    render();
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0] ?? null;
    fileInput.value = ''; // always allow re-picking the same file name later
    if (!file) return;

    if (!file.size) {
      errorEl.textContent = 'The file is empty.';
      return;
    }
    if (!isWithinMaxSize(file, MAX_ALUMNI_PHOTO_FILE_BYTES)) {
      const mb = (file.size / 1024 / 1024).toFixed(1);
      const maxMb = (MAX_ALUMNI_PHOTO_FILE_BYTES / 1024 / 1024).toFixed(0);
      errorEl.textContent = `File is too large (${mb} MB). Maximum allowed is ${maxMb} MB.`;
      return;
    }
    if (!isAllowedFileType(file, ALLOWED_ALUMNI_PHOTO_EXTENSIONS)) {
      errorEl.textContent = `Unsupported file type. Accepted: ${ALLOWED_ALUMNI_PHOTO_EXTENSIONS.join(', ').toUpperCase()}.`;
      return;
    }
    setStage({ mode: 'new', file, previewUrl: URL.createObjectURL(file) });
  });

  render();

  return {
    field: wrap,
    getStage: () => stage,
    setDisabled(disabled) {
      wrap.classList.toggle('alumni-photo-field--disabled', disabled);
      fileInput.disabled = disabled;
      box.querySelectorAll('button').forEach((btn) => { btn.disabled = disabled; });
    },
    destroy() {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
}

/**
 * @param {{
 *   mode?: 'add'|'edit',
 *   alumni?: object,                        // required for mode:'edit' — the row being edited
 *   yearRange?: { min: number, max: number },
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     full_name: string, graduation_year: number,
 *     current_position: string, organization: string, specialization: string,
 *     location: string, higher_studies: string, profile_url: string, bio: string,
 *     photo: { mode: 'unchanged'|'new'|'removed', file?: File },
 *     is_active: boolean,
 *   }) => (Promise<boolean|void>|boolean|void),
 * }} props
 * @returns {HTMLElement} A full-viewport overlay; append to the DOM to show it.
 */
export function createAlumniFormDialog({ mode = 'add', alumni = {}, yearRange = { min: 1960, max: 2100 }, onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `alumni-form-dialog-title-${dialogSeq}`;
  const isEdit = mode === 'edit';

  const overlay = createElement('div', {
    classNames: ['add-subject-dialog-overlay'],
    attrs: { style: 'position:fixed;inset:0;background:rgba(6,10,16,0.72);display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;' },
  });

  const dialog = createElement('div', {
    classNames: ['add-subject-dialog'],
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
      style: 'width:100%;max-width:560px;max-height:calc(100vh - 40px);overflow-y:auto;'
        + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
        + 'padding:24px;display:flex;flex-direction:column;gap:20px;box-shadow:0 12px 32px rgba(0,0,0,0.45);',
    },
  });

  let busy = false; // true only while this dialog's own async onSubmit(values) is in flight

  function close() {
    photoField.destroy();
    overlay.remove();
  }

  overlay.addEventListener('click', (event) => {
    if (busy) return;
    if (event.target === overlay) { close(); onCancel?.(); }
  });
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (busy) return;
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  dialog.appendChild(createElement('h3', {
    attrs: { id: titleId, style: 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);' },
    text: isEdit ? 'Edit Alumni' : 'Add Alumni',
  }));

  const s = dialogSeq;
  const fieldsWrap = createElement('div', { classNames: ['add-subject-fields'], attrs: { style: 'display:flex;flex-direction:column;gap:16px;' } });

  const nameField = createInputField({
    id: `alumni-name-${s}`, label: 'Full name', placeholder: 'e.g. Jane Rahman', value: alumni.full_name || '', maxlength: 120, required: true,
  });
  const yearField = createInputField({
    id: `alumni-year-${s}`, label: 'Batch / Graduation year', type: 'number', placeholder: 'e.g. 2021',
    value: alumni.graduation_year ?? '', required: true, attrs: { min: String(yearRange.min), max: String(yearRange.max), step: '1', inputmode: 'numeric' },
  });
  const statusField = createSelectField({
    id: `alumni-status-${s}`, label: 'Status', options: ['Active', 'Inactive'],
    value: alumni.is_active === false ? 'Inactive' : 'Active',
  });
  fieldsWrap.appendChild(nameField.field);
  fieldsWrap.appendChild(createFieldRow(yearField, statusField));

  const positionField = createInputField({
    id: `alumni-position-${s}`, label: 'Current position', placeholder: 'e.g. Process Engineer', value: alumni.current_position || '', maxlength: 150,
  });
  const organizationField = createInputField({
    id: `alumni-org-${s}`, label: 'Organization', placeholder: 'e.g. Company or institution', value: alumni.organization || '', maxlength: 150,
  });
  fieldsWrap.appendChild(createFieldRow(positionField, organizationField));

  const specializationField = createInputField({
    id: `alumni-field-${s}`, label: 'Field / specialization', placeholder: 'e.g. Process Simulation', value: alumni.specialization || '', maxlength: 120,
  });
  const locationField = createInputField({
    id: `alumni-location-${s}`, label: 'Location', placeholder: 'e.g. Dhaka, Bangladesh', value: alumni.location || '', maxlength: 120,
  });
  fieldsWrap.appendChild(createFieldRow(specializationField, locationField));

  const studiesField = createTextareaField({
    id: `alumni-studies-${s}`, label: 'Higher studies / education', rows: 2, maxlength: 300,
    placeholder: 'e.g. MSc in Chemical Engineering, BUET', value: alumni.higher_studies || '',
  });
  fieldsWrap.appendChild(studiesField.field);

  const urlField = createInputField({
    id: `alumni-url-${s}`, label: 'Professional / social link', type: 'url', placeholder: 'https://linkedin.com/in/…',
    value: alumni.profile_url || '', maxlength: 500, attrs: { autocomplete: 'off' },
  });
  fieldsWrap.appendChild(urlField.field);

  const bioField = createTextareaField({
    id: `alumni-bio-${s}`, label: 'Short biography', rows: 4, maxlength: 1200,
    placeholder: 'A few lines about their journey since graduating.', value: alumni.bio || '',
  });
  fieldsWrap.appendChild(bioField.field);

  const photoField = createAlumniPhotoField({
    id: `alumni-photo-${s}`, initialUrl: alumni.photo_url || '', name: alumni.full_name || '',
  });
  fieldsWrap.appendChild(photoField.field);

  dialog.appendChild(fieldsWrap);

  const errorEl = createElement('p', {
    attrs: { role: 'alert', style: 'font-family:var(--ff-body);font-size:12.5px;color:var(--red);min-height:16px;' },
  });
  dialog.appendChild(errorEl);

  const footer = createElement('div', { classNames: ['admin-action-group', 'admin-action-group--end'] });

  const cancelBtn = createElement('button', {
    classNames: ['admin-btn', 'admin-btn--secondary'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  cancelBtn.addEventListener('click', () => { if (busy) return; close(); onCancel?.(); });

  const submitBtn = createElement('button', {
    classNames: ['admin-btn', 'admin-btn--primary'],
    attrs: { type: 'button' },
    text: isEdit ? 'Save Changes' : 'Add Alumni',
  });
  const formControls = [
    nameField, yearField, statusField, positionField, organizationField,
    specializationField, locationField, studiesField, urlField, bioField,
  ];

  function setBusy(next) {
    busy = next;
    formControls.forEach((f) => { f.control.disabled = next; });
    photoField.setDisabled(next);
    cancelBtn.disabled = next;
    submitBtn.disabled = next;
    submitBtn.textContent = next ? (isEdit ? 'Saving…' : 'Adding…') : (isEdit ? 'Save Changes' : 'Add Alumni');
  }

  submitBtn.addEventListener('click', async () => {
    if (busy) return;

    const fullName = nameField.control.value.trim();
    const yearRaw = yearField.control.value.trim();
    const year = Number(yearRaw);

    if (!fullName) {
      errorEl.textContent = 'Full name is required.';
      return;
    }
    if (!yearRaw || !Number.isInteger(year) || year < yearRange.min || year > yearRange.max) {
      errorEl.textContent = `Batch / graduation year must be a whole year between ${yearRange.min} and ${yearRange.max}.`;
      return;
    }

    const values = {
      full_name: fullName,
      graduation_year: year,
      current_position: positionField.control.value.trim(),
      organization: organizationField.control.value.trim(),
      specialization: specializationField.control.value.trim(),
      location: locationField.control.value.trim(),
      higher_studies: studiesField.control.value.trim(),
      profile_url: urlField.control.value.trim(),
      bio: bioField.control.value.trim(),
      photo: photoField.getStage(),
      is_active: statusField.control.value === 'Active',
    };

    errorEl.textContent = '';
    setBusy(true);

    // AdminAlumniPage.js's onSubmit performs the upload (if any), the
    // create/update call and its own toast, then resolves to a boolean:
    // `false` keeps this dialog open (busy cleared) so the admin can fix
    // something and retry; anything else closes it.
    const shouldClose = await onSubmit?.(values);

    if (shouldClose === false) {
      setBusy(false);
      return;
    }

    close();
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);
  setTimeout(() => nameField.control.focus(), 0);

  return overlay;
}

export default createAlumniFormDialog;

/**
 * components/dashboard/TeacherFormDialog.js
 * ─────────────────────────────────────────────────────────────────
 * Add/Edit Teacher dialog. Opened by pages/admin/AdminTeachersPage.js
 * (UI Polish phase, spec §12) for both "+ Add Teacher" and a row's
 * "Edit" — one dialog, a `mode` prop, rather than two near-identical
 * files (components/dashboard/AddSubjectDialog.js / EditSubjectDialog.js's
 * shape) — spec §15's own validation checklist plus this phase's
 * already-large footprint made one parameterized file the more
 * proportionate choice for a 5-field form than a second near-copy.
 *
 * Styled with the shared `.admin-input` / `.admin-select` /
 * `.admin-btn` classes (styles/pages/admin.css, spec §11) rather than
 * an inline STYLE block — the first dialog in this project to do so;
 * every existing *Dialog.js still uses its own inline copy (see
 * admin.css's own "SHARED ADMIN CONTROLS" section header for why
 * those weren't all switched over this same phase). New dialogs
 * should follow this file's shape instead of AddSubjectDialog.js's
 * from here on.
 *
 * Content-agnostic in the same sense every dialog in this directory
 * is (data + callbacks in as props, no services/*.service.js import)
 * — but title/email/photo/display_order/is_active as concepts are
 * teacher-specific, so this isn't a fully generic form builder either,
 * matching this directory's existing "one dialog per entity" norm.
 * config/storage.config.js is imported for two plain constants (an
 * allow-list + a byte limit) — not a services/*.service.js import, no
 * Supabase/network code runs here, same as every other config import
 * elsewhere in this project.
 *
 * "Cancel", the backdrop, and Escape all close without calling
 * `onSubmit`. Submitting reads the five fields, does the same
 * required-field/title-enum check teachers.service.js#createTeacher()
 * itself repeats server-side (defense in depth, not a replacement for
 * it — same relationship every other dialog's light client check has
 * to its service function), disables the form, and awaits `onSubmit`
 * — the actual photo upload (if any) plus the create/update call and
 * its own rollback all happen there, in AdminTeachersPage.js, the same
 * "the dialog only stages, the page performs and owns rollback" split
 * pages/admin/AdminSettingsPage.js's Branding fields already use (see
 * this file's own createTeacherPhotoField()). `onSubmit` returning
 * `false` keeps this dialog open with the busy state cleared, so the
 * admin can fix something and retry — same contract components/
 * dashboard/UploadGalleryMediaDialog.js's own submit handler already
 * uses; anything else closes it.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { isAllowedFileType, isWithinMaxSize } from '../../utils/validators.js';
import { ALLOWED_TEACHER_PHOTO_EXTENSIONS, MAX_TEACHER_PHOTO_FILE_BYTES } from '../../config/storage.config.js';

let dialogSeq = 0; // unique id suffix per dialog instance

function createInputField({ id, label, placeholder, type = 'text', value = '' }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: 'display:flex;flex-direction:column;gap:6px;' } });
  field.appendChild(createElement('label', {
    attrs: { for: id, style: 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);' },
    text: label,
  }));
  const input = createElement('input', {
    classNames: ['admin-input'],
    attrs: { id, type, placeholder: placeholder ?? '', value },
  });
  field.appendChild(input);
  return { field, control: input };
}

function createSelectField({ id, label, options, value }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: 'display:flex;flex-direction:column;gap:6px;' } });
  field.appendChild(createElement('label', {
    attrs: { for: id, style: 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);' },
    text: label,
  }));
  const select = createElement('select', { classNames: ['admin-select'], attrs: { id } });
  options.forEach((option) => {
    const optValue = typeof option === 'string' ? option : option.value;
    const optLabel = typeof option === 'string' ? option : option.label;
    const optAttrs = { value: optValue };
    if (optValue === value) optAttrs.selected = '';
    select.appendChild(createElement('option', { attrs: optAttrs, text: optLabel }));
  });
  field.appendChild(select);
  return { field, control: select };
}

/**
 * The Photo field — FINAL PRE-LAUNCH FIX. Same staged-upload shape as
 * pages/admin/AdminSettingsPage.js#createBrandingField() (see that
 * function's own doc comment for the full reasoning this mirrors):
 * nothing uploads to Storage here, this only stages a File (or a
 * removal) in memory; AdminTeachersPage.js's onSubmit reads it back
 * via getStage() and performs the actual uploadTeacherPhoto() call —
 * and its own rollback — once the admin clicks Save/Add.
 *
 * Circular preview (a headshot, not a logo/banner) is the only real
 * difference from createBrandingField() — see this field's CSS
 * (styles/pages/admin.css, "Teacher Photo field") for that — plus
 * validating via utils/validators.js's isAllowedFileType()/
 * isWithinMaxSize() rather than services/core/fileValidation.js's
 * validateResourceFile(), since this file stays free of any
 * services/*.service.js import (see this file's own header comment).
 * Same two states for the same documented accessibility reason
 * createBrandingField() already gives: a single full-cover <button>
 * when empty; a plain <div> with two sibling <button>s (Replace,
 * Remove) when filled — never a div with role="button" wrapping
 * nested real <button>s.
 *
 * @returns {{
 *   field: HTMLElement,
 *   getStage: () => { mode: 'unchanged'|'new'|'removed', file?: File, previewUrl?: string },
 *   setDisabled: (disabled: boolean) => void,
 *   destroy: () => void,
 * }}
 */
function createTeacherPhotoField({ id, initialUrl, name }) {
  let stage = { mode: 'unchanged' };
  let objectUrl = null; // revoked on every stage change / destroy() to avoid leaking blob URLs

  const wrap = createElement('div', { classNames: ['add-subject-field'], attrs: { style: 'display:flex;flex-direction:column;gap:6px;' } });
  wrap.appendChild(createElement('label', {
    attrs: { id: `${id}-label`, style: 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);' },
    text: 'Photo',
  }));

  const box = createElement('div', { classNames: ['teacher-photo-box'] });
  const fileInput = createElement('input', {
    attrs: {
      type: 'file',
      accept: ALLOWED_TEACHER_PHOTO_EXTENSIONS.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });
  const errorEl = createElement('p', { classNames: ['teacher-photo-error'], attrs: { role: 'alert' } });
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
    box.classList.toggle('teacher-photo-box--filled', Boolean(url));

    if (url) {
      box.appendChild(createElement('img', {
        classNames: ['teacher-photo-preview'],
        attrs: { src: url, alt: name ? `Photo of ${name}` : 'Teacher photo preview' },
      }));
      const actions = createElement('div', { classNames: ['teacher-photo-actions'] });
      const replaceBtn = createElement('button', {
        classNames: ['teacher-photo-action'],
        attrs: { type: 'button', 'aria-describedby': `${id}-label` },
        text: 'Replace',
      });
      replaceBtn.addEventListener('click', () => fileInput.click());
      const removeBtn = createElement('button', {
        classNames: ['teacher-photo-action', 'teacher-photo-action--danger'],
        attrs: { type: 'button', 'aria-describedby': `${id}-label` },
        text: 'Remove',
      });
      removeBtn.addEventListener('click', () => setStage({ mode: 'removed' }));
      actions.appendChild(replaceBtn);
      actions.appendChild(removeBtn);
      box.appendChild(actions);
    } else {
      const trigger = createElement('button', {
        classNames: ['teacher-photo-trigger'],
        attrs: { type: 'button', id, 'aria-describedby': `${id}-label` },
      });
      trigger.appendChild(createElement('span', { classNames: ['teacher-photo-icon'], attrs: { 'aria-hidden': 'true' }, text: '👤' }));
      trigger.appendChild(createElement('span', {
        classNames: ['teacher-photo-note'],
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
    if (!isWithinMaxSize(file, MAX_TEACHER_PHOTO_FILE_BYTES)) {
      const mb = (file.size / 1024 / 1024).toFixed(1);
      const maxMb = (MAX_TEACHER_PHOTO_FILE_BYTES / 1024 / 1024).toFixed(0);
      errorEl.textContent = `File is too large (${mb} MB). Maximum allowed is ${maxMb} MB.`;
      return;
    }
    if (!isAllowedFileType(file, ALLOWED_TEACHER_PHOTO_EXTENSIONS)) {
      errorEl.textContent = `Unsupported file type. Accepted: ${ALLOWED_TEACHER_PHOTO_EXTENSIONS.join(', ').toUpperCase()}.`;
      return;
    }
    setStage({ mode: 'new', file, previewUrl: URL.createObjectURL(file) });
  });

  render();

  return {
    field: wrap,
    getStage: () => stage,
    setDisabled(disabled) {
      wrap.classList.toggle('teacher-photo-field--disabled', disabled);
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
 *   titles?: string[],           // TEACHER_TITLES from teachers.service.js
 *   teacher?: object,            // required for mode:'edit' — the row being edited
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     name: string, email: string, title: string,
 *     photo: { mode: 'unchanged'|'new'|'removed', file?: File },
 *     display_order: number, is_active: boolean,
 *   }) => (Promise<boolean|void>|boolean|void),
 * }} props
 * @returns {HTMLElement} A full-viewport overlay; append to the DOM to show it.
 */
export function createTeacherFormDialog({ mode = 'add', titles = [], teacher = {}, onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `teacher-form-dialog-title-${dialogSeq}`;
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
      style: 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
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
    if (busy) return; // no in-flight save can actually be aborted — see this file's header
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
    text: isEdit ? 'Edit Teacher' : 'Add Teacher',
  }));

  const fieldsWrap = createElement('div', { classNames: ['add-subject-fields'], attrs: { style: 'display:flex;flex-direction:column;gap:16px;' } });

  const nameField = createInputField({
    id: `teacher-name-${dialogSeq}`, label: 'Name', placeholder: 'e.g. Dr. Jane Rahman', value: teacher.name || '',
  });
  fieldsWrap.appendChild(nameField.field);

  const emailField = createInputField({
    id: `teacher-email-${dialogSeq}`, label: 'Email', placeholder: 'e.g. jane.rahman@ruet.ac.bd', type: 'email', value: teacher.email || '',
  });
  fieldsWrap.appendChild(emailField.field);

  const titleField = createSelectField({
    id: `teacher-title-${dialogSeq}`, label: 'Title', options: titles, value: teacher.title || titles[0],
  });
  fieldsWrap.appendChild(titleField.field);

  const photoField = createTeacherPhotoField({
    id: `teacher-photo-${dialogSeq}`, initialUrl: teacher.photo_url || '', name: teacher.name || '',
  });
  fieldsWrap.appendChild(photoField.field);

  const orderField = createInputField({
    id: `teacher-order-${dialogSeq}`, label: 'Display Order', type: 'number', value: teacher.display_order ?? 0,
  });
  fieldsWrap.appendChild(orderField.field);

  const statusField = createSelectField({
    id: `teacher-status-${dialogSeq}`, label: 'Status', options: ['Active', 'Inactive'],
    value: teacher.is_active === false ? 'Inactive' : 'Active',
  });
  fieldsWrap.appendChild(statusField.field);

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
    text: isEdit ? 'Save Changes' : 'Add Teacher',
  });
  const formControls = [nameField, emailField, titleField, orderField, statusField];

  function setBusy(next) {
    busy = next;
    formControls.forEach((f) => { f.control.disabled = next; });
    photoField.setDisabled(next);
    cancelBtn.disabled = next;
    submitBtn.disabled = next;
    submitBtn.textContent = next ? (isEdit ? 'Saving…' : 'Adding…') : (isEdit ? 'Save Changes' : 'Add Teacher');
  }

  submitBtn.addEventListener('click', async () => {
    if (busy) return;

    const name = nameField.control.value.trim();
    const email = emailField.control.value.trim();
    const title = titleField.control.value;

    if (!name || !email) {
      errorEl.textContent = 'Name and email are required.';
      return;
    }
    if (!titles.includes(title)) {
      errorEl.textContent = 'Please choose a valid title.';
      return;
    }

    const values = {
      name,
      email,
      title,
      photo: photoField.getStage(),
      display_order: Number(orderField.control.value) || 0,
      is_active: statusField.control.value === 'Active',
    };

    errorEl.textContent = '';
    setBusy(true);

    // AdminTeachersPage.js's onSubmit performs the actual upload (if
    // any) plus the create/update call, shows its own success/failure
    // toast, and resolves to a boolean: `false` keeps this dialog open
    // with the busy state cleared so the admin can retry; anything
    // else (including no return value) closes it — same contract
    // components/dashboard/UploadGalleryMediaDialog.js's own submit
    // handler already uses.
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

export default createTeacherFormDialog;

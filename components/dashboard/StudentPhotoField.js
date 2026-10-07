/**
 * components/dashboard/StudentPhotoField.js
 * ─────────────────────────────────────────────────────────────────
 * FINAL ADMIN MICRO-FIX — Student Manager Photo Upload.
 *
 * The staged-upload "Photo" field shared by AddStudentDialog.js and
 * EditStudentDialog.js, replacing both dialogs' old plain-text
 * "Avatar URL" field. Pulled into its own module rather than becoming
 * a second copy-pasted implementation inside each dialog — same
 * "extract it, reuse it, avoid duplication" reasoning
 * components/common/Avatar.js's own header already gives, and the two
 * dialogs need to stay behaviorally identical here (a student's photo
 * field shouldn't validate or render subtly differently depending on
 * which dialog it was opened from).
 *
 * Architecture directly mirrors TeacherFormDialog.js#
 * createTeacherPhotoField() (the reference implementation this whole
 * feature was asked to follow) and pages/admin/AdminSettingsPage.js#
 * createBrandingField() before it: nothing uploads to Storage here —
 * this only stages a File (or a removal) in memory. The *caller*
 * (pages/admin/AdminStudentsPage.js's onAddStudentSubmit/onEditSubmit)
 * reads the staged value back via getStage() and performs the actual
 * uploadStudentAvatarAdmin() call — and its own rollback — once the
 * admin submits the dialog. Validates with the same utils/validators.js
 * isAllowedFileType()/isWithinMaxSize() pair TeacherFormDialog.js uses,
 * against ALLOWED_STUDENT_AVATAR_EXTENSIONS/MAX_STUDENT_AVATAR_FILE_BYTES
 * (config/storage.config.js) — the same limits
 * services/storage.service.js#uploadStudentAvatar()/
 * uploadStudentAvatarAdmin() enforce server-side, so a rejected file
 * never reaches an actual upload attempt. Same two-state shape for the
 * same documented accessibility reason: a single full-cover <button>
 * when empty; a plain <div> with two sibling <button>s (Replace,
 * Remove) when filled — never a div with role="button" wrapping nested
 * real <button>s.
 *
 * One deliberate difference from Teacher's version: when there is no
 * photo to show, Teacher's empty state always shows a generic "👤"
 * icon. This field shows components/common/Avatar.js's own
 * initial-letter avatar instead whenever a `name` is available — the
 * spec for this phase calls that out explicitly for Edit ("If no
 * uploaded photo exists, show the normal initial-letter/default
 * avatar"), and it's a harmless, more informative default for Add too
 * once the admin has typed a name. `name` starts blank on Add (no
 * live-update wiring to the Full Name field — out of this phase's
 * footprint), so Add's empty state falls back to the same generic icon
 * Teacher's Add dialog shows for the same reason.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';
import { isAllowedFileType, isWithinMaxSize } from '../../utils/validators.js';
import { ALLOWED_STUDENT_AVATAR_EXTENSIONS, MAX_STUDENT_AVATAR_FILE_BYTES } from '../../config/storage.config.js';

/**
 * @param {{ id: string, initialUrl?: string|null, name?: string }} options
 *   `initialUrl` — the student's current resolved avatar_url (already
 *   precedence-resolved by services/students.service.js#_flattenBatch:
 *   avatar_path's Storage URL if set, else the legacy avatar_url, else
 *   falsy) — pass `student.avatar_url` straight through from
 *   EditStudentDialog.js's own `student` prop. Leave unset/falsy for
 *   AddStudentDialog.js — a brand-new student never has one yet.
 *   `name` — used only for the initial-letter fallback avatar (see
 *   this file's header); has no effect once a real photo is showing.
 * @returns {{
 *   field: HTMLElement,
 *   getStage: () => { mode: 'unchanged'|'new'|'removed', file?: File, previewUrl?: string },
 *   setDisabled: (disabled: boolean) => void,
 *   destroy: () => void,
 * }}
 */
export function createStudentPhotoField({ id, initialUrl = '', name = '' } = {}) {
  let stage = { mode: 'unchanged' };
  let objectUrl = null; // revoked on every stage change / destroy() to avoid leaking blob URLs

  const wrap = createElement('div', { classNames: ['student-photo-field'], attrs: { style: 'display:flex;flex-direction:column;gap:6px;' } });
  wrap.appendChild(createElement('label', {
    attrs: { id: `${id}-label`, style: 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);' },
    text: 'Photo',
  }));

  const box = createElement('div', { classNames: ['student-photo-box'] });
  const fileInput = createElement('input', {
    attrs: {
      type: 'file',
      accept: ALLOWED_STUDENT_AVATAR_EXTENSIONS.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });
  const errorEl = createElement('p', { classNames: ['student-photo-error'], attrs: { role: 'alert' } });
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
    box.classList.toggle('student-photo-box--filled', Boolean(url));

    if (url) {
      box.appendChild(createElement('img', {
        classNames: ['student-photo-preview'],
        attrs: { src: url, alt: name ? `Photo of ${name}` : 'Student photo preview' },
      }));
      const actions = createElement('div', { classNames: ['student-photo-actions'] });
      const replaceBtn = createElement('button', {
        classNames: ['student-photo-action'],
        attrs: { type: 'button', 'aria-describedby': `${id}-label` },
        text: 'Replace',
      });
      replaceBtn.addEventListener('click', () => fileInput.click());
      const removeBtn = createElement('button', {
        classNames: ['student-photo-action', 'student-photo-action--danger'],
        attrs: { type: 'button', 'aria-describedby': `${id}-label` },
        text: 'Remove',
      });
      removeBtn.addEventListener('click', () => setStage({ mode: 'removed' }));
      actions.appendChild(replaceBtn);
      actions.appendChild(removeBtn);
      box.appendChild(actions);
    } else {
      const trigger = createElement('button', {
        classNames: ['student-photo-trigger'],
        attrs: { type: 'button', id, 'aria-describedby': `${id}-label` },
      });
      // Initial-letter avatar when a name is available (this file's
      // header — spec's explicit ask for Edit's empty state); generic
      // icon otherwise (Add, before a name has been typed).
      if (name && name.trim()) {
        trigger.appendChild(createAvatar({ name, classNames: ['avatar--photo-field'] }));
      } else {
        trigger.appendChild(createElement('span', { classNames: ['student-photo-icon'], attrs: { 'aria-hidden': 'true' }, text: '👤' }));
      }
      trigger.appendChild(createElement('span', {
        classNames: ['student-photo-note'],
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
    if (!isWithinMaxSize(file, MAX_STUDENT_AVATAR_FILE_BYTES)) {
      const mb = (file.size / 1024 / 1024).toFixed(1);
      const maxMb = (MAX_STUDENT_AVATAR_FILE_BYTES / 1024 / 1024).toFixed(0);
      errorEl.textContent = `File is too large (${mb} MB). Maximum allowed is ${maxMb} MB.`;
      return;
    }
    if (!isAllowedFileType(file, ALLOWED_STUDENT_AVATAR_EXTENSIONS)) {
      errorEl.textContent = `Unsupported file type. Accepted: ${ALLOWED_STUDENT_AVATAR_EXTENSIONS.join(', ').toUpperCase()}.`;
      return;
    }
    setStage({ mode: 'new', file, previewUrl: URL.createObjectURL(file) });
  });

  render();

  return {
    field: wrap,
    getStage: () => stage,
    setDisabled(disabled) {
      wrap.classList.toggle('student-photo-field--disabled', disabled);
      fileInput.disabled = disabled;
      box.querySelectorAll('button').forEach((btn) => { btn.disabled = disabled; });
    },
    destroy() {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
}

export default createStudentPhotoField;

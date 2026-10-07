/**
 * components/students/StudentProfileRequestDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Create Your Student Profile" form (pre-launch fix #3b —
 * Student-Submitted Profile Onboarding). Opened from the Students
 * page and the Account page by components/students/ProfileRequestStatus.js's
 * own action buttons; submitting it sends the student's OWN profile
 * information to an admin for review — it never creates or edits an
 * official `students` row (see database/migrations/021_student_profile_requests.sql).
 *
 * Replaces the old "find yourself in the directory → Claim this
 * profile" entry point entirely: there is no student picker here, and
 * components/students/ClaimConfirmationDialog.js is no longer opened
 * from any student-facing surface (it survives only as the Admin
 * Requests tab's approve confirmation).
 *
 * FIELDS — seven, all drawn from the real `students` schema
 * (013_batch_and_student_directory.sql / 018's avatar_path), plus the
 * account email the admin needs to identify the requester (`profiles`
 * has no email column — 007):
 *
 *   Full Name     required   -> students.full_name
 *   Student Roll  required   -> students.student_roll
 *   Batch         required   -> students.batch_id
 *   Department    optional   -> students.department (free text, no
 *                              fixed list — same reasoning
 *                              AddStudentDialog.js documents)
 *   Nickname      optional   -> students.nickname
 *   Photo         optional   -> students.avatar_path, staged only
 *   Bio           optional   -> students.bio
 *   Email         read-only  -> DISPLAY ONLY. Shown so the student can
 *                              see what an admin will check them
 *                              against, but not submitted: the RPC
 *                              derives it from the authenticated
 *                              identity instead, because a value this
 *                              form supplied would be a value the
 *                              applicant chose.
 *
 * Nickname and Bio (added by 023_student_request_nickname_bio.sql) are
 * validated exactly like Department immediately above them — optional,
 * free text, no format check — matching AddStudentDialog.js's own
 * treatment of the same two fields exactly, per that fix's own
 * requirement. facebook_url remains out of scope; the reasoning below
 * for leaving it out still applies to it specifically.
 *
 * Deliberately NOT collected: facebook_url. It is directory decoration
 * rather than identity evidence, and an admin can add it afterward
 * through the existing Student Manager — this phase's own "do not
 * invent a giant profile form" constraint (which no longer extends to
 * Nickname/Bio — see immediately above).
 *
 * Student Roll is required HERE even though students.student_roll is
 * nullable at the database layer: it is the field an admin actually
 * verifies against, and it is what the duplicate check in
 * submit_student_profile_request() matches on (013's own
 * UNIQUE(batch_id, student_roll) pair). An admin adding a row by hand
 * may still legitimately not know a roll yet — that path is unchanged
 * and still allows blank.
 *
 * Chrome (overlay, dialog box, field builders, hover/focus style
 * swapping, busy state, Escape/backdrop close) is copied from
 * components/dashboard/AddStudentDialog.js, which is the closest
 * existing analogue — same field set, same validation shape, same
 * "onSubmit resolves to `false` to keep the dialog open with the busy
 * state cleared, anything else closes it" contract.
 *
 * ONE deliberate divergence from that file: the Photo field is built
 * inline here instead of importing components/dashboard/StudentPhotoField.js.
 * That component is styled entirely by `.student-photo-*` rules in
 * styles/pages/admin.css, which no student-facing page loads (see
 * pages/students/index.html and pages/account/index.html — students.css
 * and account.css respectively), so reusing it would render an
 * unstyled box on both pages this dialog opens from. The staged
 * behaviour is identical — nothing uploads here; getStage() hands the
 * caller `{ mode, file }` and the caller performs the real
 * uploadStudentAvatar() call and its own rollback — and the same
 * utils/validators.js + config/storage.config.js limits are enforced,
 * so a file rejected here is exactly a file the server would reject.
 *
 * No services/*.service.js import, per components/README.md — the two
 * calling pages own the upload, the RPC call, and their results.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { isNonEmptyString, isAllowedFileType, isWithinMaxSize } from '../../utils/validators.js';
import { createAvatar } from '../common/Avatar.js';
import { ALLOWED_STUDENT_AVATAR_EXTENSIONS, MAX_STUDENT_AVATAR_FILE_BYTES } from '../../config/storage.config.js';

// ── Inline style constants — copied 1:1 from AddStudentDialog.js
// ── (itself copied from AddSubjectDialog.js / UploadResourceDialog.js);
// ── see those files' own headers for why every dialog in this codebase
// ── is styled inline rather than in a stylesheet. PHOTO_* are this
// ── file's own, standing in for admin.css's `.student-photo-*` rules
// ── which no student-facing page loads (see this file's header). ────

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:20px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);';

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';
const INTRO_STYLE = 'font-family:var(--ff-body);font-size:13.5px;color:var(--text2);line-height:1.5;';

const FIELDS_WRAP_STYLE = 'display:flex;flex-direction:column;gap:16px;';
const FIELD_STYLE = 'display:flex;flex-direction:column;gap:6px;';
const LABEL_STYLE = 'font-family:var(--ff-body);font-size:12.5px;font-weight:500;color:var(--text2);';
const HINT_STYLE = 'font-family:var(--ff-body);font-size:12px;color:var(--text3);line-height:1.4;';

const CONTROL_BASE_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text);'
  + 'background:var(--bg3);border:1px solid var(--border2);border-radius:8px;'
  + 'padding:10px 12px;width:100%;';
const INPUT_STYLE = CONTROL_BASE_STYLE;
const INPUT_FOCUS_STYLE = `${CONTROL_BASE_STYLE}border-color:var(--teal);`;
const INPUT_ERROR_STYLE = `${CONTROL_BASE_STYLE}border-color:var(--red);`;
const READONLY_STYLE = `${CONTROL_BASE_STYLE}color:var(--text3);cursor:not-allowed;`;
const SELECT_STYLE = `${CONTROL_BASE_STYLE}cursor:pointer;`;
const SELECT_FOCUS_STYLE = `${SELECT_STYLE}border-color:var(--teal);`;
const SELECT_ERROR_STYLE = `${SELECT_STYLE}border-color:var(--red);`;

// 023_student_request_nickname_bio.sql — Bio's field, same recipe as
// AddStudentDialog.js's own TEXTAREA_STYLE/TEXTAREA_FOCUS_STYLE.
const TEXTAREA_STYLE = `${CONTROL_BASE_STYLE}font-family:var(--ff-body);resize:vertical;min-height:70px;`;
const TEXTAREA_FOCUS_STYLE = `${TEXTAREA_STYLE}border-color:var(--teal);`;

const ERROR_TEXT_STYLE = 'font-family:var(--ff-body);font-size:12px;color:var(--red);line-height:1.4;';

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;
const CANCEL_BTN_DISABLED_STYLE = `${CANCEL_BTN_STYLE}opacity:0.6;cursor:not-allowed;`;

const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;
const SUBMIT_BTN_DISABLED_STYLE = `${SUBMIT_BTN_STYLE}opacity:0.7;cursor:not-allowed;`;

const PHOTO_BOX_STYLE = 'display:flex;align-items:center;gap:14px;padding:12px;border-radius:10px;'
  + 'border:1px dashed var(--border2);background:var(--bg3);';
const PHOTO_TRIGGER_STYLE = 'display:flex;align-items:center;gap:12px;background:transparent;border:0;'
  + 'padding:0;cursor:pointer;color:var(--text2);font-family:var(--ff-body);font-size:13px;text-align:left;';
const PHOTO_PREVIEW_STYLE = 'width:48px;height:48px;border-radius:50%;object-fit:cover;flex-shrink:0;'
  + 'border:1px solid var(--border2);';
const PHOTO_ACTIONS_STYLE = 'display:flex;align-items:center;gap:8px;flex-wrap:wrap;';
const PHOTO_ACTION_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-family:var(--ff-body);font-size:12.5px;font-weight:600;border-radius:7px;'
  + 'padding:6px 12px;cursor:pointer;white-space:nowrap;';
const PHOTO_ACTION_DANGER_STYLE = `${PHOTO_ACTION_STYLE}color:var(--red);border-color:rgba(226,67,74,0.35);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every dialog in this codebase. `isDisabled` skips both while a submission is in flight. */
function applyHoverStyle(el, baseStyle, hoverStyle, isDisabled = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { if (!isDisabled()) el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { if (!isDisabled()) el.style.cssText = baseStyle; });
}

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. Skipped while invalid — see UploadResourceDialog.js's own copy. */
function applyFocusStyle(el, baseStyle, focusStyle, isInvalid = () => false) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { if (!isInvalid()) el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { if (!isInvalid()) el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/** Required text input with an inline error slot — same shape as AddStudentDialog.js#createRequiredTextField(). */
function createTextField({ id, label, placeholder, hint, value = '', required = false }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['profile-request-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['profile-request-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });
  input.value = value ?? '';

  if (hint) field.appendChild(createElement('p', { attrs: { style: HINT_STYLE }, text: hint }));

  const errorEl = createElement('p', {
    classNames: ['profile-request-field-error'],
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
  return { field, control: input, setError: required ? setError : () => {} };
}

/** Required dropdown with an inline error slot and a disabled placeholder option — same shape as AddStudentDialog.js#createRequiredSelectField(). */
function createSelectField({ id, label, options, placeholder, value = '' }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['profile-request-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', {
    classNames: ['profile-request-select'],
    attrs: { id, 'aria-describedby': errorId },
  });

  if (placeholder) {
    select.appendChild(createElement('option', { attrs: { value: '', disabled: '' }, text: placeholder }));
  }
  options.forEach((option) => {
    select.appendChild(createElement('option', { attrs: { value: option.value }, text: option.label }));
  });
  // Restore a previous choice when resubmitting; otherwise start on the
  // placeholder so "nothing chosen" stays a real, detectable state.
  select.value = options.some((o) => o.value === value) ? value : '';

  const errorEl = createElement('p', {
    classNames: ['profile-request-field-error'],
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

  field.appendChild(select);
  field.appendChild(errorEl);
  return { field, control: select, setError };
}

/** Read-only account email — shown so the student can see what an admin will verify against, and submitted with the request, but never typed. */
function createReadOnlyField({ id, label, value, hint }) {
  const field = createElement('div', { classNames: ['profile-request-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));
  const input = createElement('input', {
    classNames: ['profile-request-input'],
    attrs: { id, type: 'text', readonly: '', tabindex: '-1', style: READONLY_STYLE },
  });
  input.value = value ?? '';
  field.appendChild(input);
  if (hint) field.appendChild(createElement('p', { attrs: { style: HINT_STYLE }, text: hint }));
  return { field, control: input };
}

/**
 * Optional multi-line field, no validation — 023_student_request_nickname_bio.sql's
 * Bio field. Same shape as UploadResourceDialog.js#createTextareaField()'s
 * Description field (also optional, also unvalidated): no error slot at
 * all, since there is never anything to reject here — matching
 * AddStudentDialog.js's own Bio field exactly.
 */
function createTextareaField({ id, label, placeholder, value = '' }) {
  const field = createElement('div', { classNames: ['profile-request-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const textarea = createElement('textarea', {
    classNames: ['profile-request-textarea'],
    attrs: { id, rows: '3', placeholder: placeholder ?? '' },
  });
  textarea.value = value ?? '';
  applyFocusStyle(textarea, TEXTAREA_STYLE, TEXTAREA_FOCUS_STYLE);

  field.appendChild(textarea);
  return { field, control: textarea };
}

/**
 * Staged photo field — behaviourally identical to
 * components/dashboard/StudentPhotoField.js (nothing uploads; the
 * caller reads getStage() and does the real work), styled inline so it
 * works on pages that don't load admin.css. See this file's header.
 *
 * @param {{ id: string, initialUrl?: string|null, name?: string }} options
 */
function createPhotoField({ id, initialUrl = '', name = '' } = {}) {
  let stage = { mode: 'unchanged' };
  let objectUrl = null; // revoked on every stage change / destroy() so no blob: URL leaks

  const wrap = createElement('div', { classNames: ['profile-request-photo-field'], attrs: { style: FIELD_STYLE } });
  wrap.appendChild(createElement('label', {
    attrs: { id: `${id}-label`, style: LABEL_STYLE },
    text: 'Profile Photo (optional)',
  }));

  const box = createElement('div', { classNames: ['profile-request-photo-box'], attrs: { style: PHOTO_BOX_STYLE } });
  const fileInput = createElement('input', {
    attrs: {
      type: 'file',
      accept: ALLOWED_STUDENT_AVATAR_EXTENSIONS.map((ext) => `.${ext}`).join(','),
      hidden: '',
      tabindex: '-1',
      'aria-hidden': 'true',
    },
  });
  const errorEl = createElement('p', {
    classNames: ['profile-request-photo-error'],
    attrs: { role: 'alert', style: `${ERROR_TEXT_STYLE}display:none;` },
  });
  wrap.appendChild(box);
  wrap.appendChild(fileInput);
  wrap.appendChild(errorEl);

  function activeUrl() {
    if (stage.mode === 'new') return stage.previewUrl;
    if (stage.mode === 'removed') return null;
    return initialUrl || null;
  }

  function setError(message) {
    errorEl.textContent = message || '';
    errorEl.style.display = message ? 'block' : 'none';
  }

  function render() {
    removeChildren(box);
    const url = activeUrl();

    if (url) {
      box.appendChild(createElement('img', {
        attrs: { src: url, alt: name ? `Photo of ${name}` : 'Profile photo preview', style: PHOTO_PREVIEW_STYLE },
      }));
      const actions = createElement('div', { attrs: { style: PHOTO_ACTIONS_STYLE } });
      const replaceBtn = createElement('button', {
        attrs: { type: 'button', style: PHOTO_ACTION_STYLE, 'aria-describedby': `${id}-label` },
        text: 'Replace',
      });
      replaceBtn.addEventListener('click', () => fileInput.click());
      const removeBtn = createElement('button', {
        attrs: { type: 'button', style: PHOTO_ACTION_DANGER_STYLE, 'aria-describedby': `${id}-label` },
        text: 'Remove',
      });
      removeBtn.addEventListener('click', () => setStage({ mode: 'removed' }));
      actions.appendChild(replaceBtn);
      actions.appendChild(removeBtn);
      box.appendChild(actions);
    } else {
      const trigger = createElement('button', {
        attrs: { type: 'button', id, style: PHOTO_TRIGGER_STYLE, 'aria-describedby': `${id}-label` },
      });
      // Initial-letter avatar once a name is known, generic icon
      // otherwise — same two-state fallback StudentPhotoField.js uses.
      if (name && name.trim()) {
        trigger.appendChild(createAvatar({ name, classNames: ['avatar--photo-field'] }));
      } else {
        trigger.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true', style: 'font-size:28px;' }, text: '👤' }));
      }
      trigger.appendChild(createElement('span', {
        text: stage.mode === 'removed' ? 'Photo will be removed' : 'Click to add a photo',
      }));
      trigger.addEventListener('click', () => fileInput.click());
      box.appendChild(trigger);
    }
  }

  function setStage(next) {
    if (objectUrl) { URL.revokeObjectURL(objectUrl); objectUrl = null; }
    stage = next;
    if (stage.mode === 'new') objectUrl = stage.previewUrl;
    setError(null);
    render();
  }

  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0] ?? null;
    fileInput.value = ''; // always allow re-picking the same file name later
    if (!file) return;

    if (!file.size) {
      setError('The file is empty.');
      return;
    }
    if (!isWithinMaxSize(file, MAX_STUDENT_AVATAR_FILE_BYTES)) {
      const mb = (file.size / 1024 / 1024).toFixed(1);
      const maxMb = (MAX_STUDENT_AVATAR_FILE_BYTES / 1024 / 1024).toFixed(0);
      setError(`File is too large (${mb} MB). Maximum allowed is ${maxMb} MB.`);
      return;
    }
    if (!isAllowedFileType(file, ALLOWED_STUDENT_AVATAR_EXTENSIONS)) {
      setError(`Unsupported file type. Accepted: ${ALLOWED_STUDENT_AVATAR_EXTENSIONS.join(', ').toUpperCase()}.`);
      return;
    }
    setStage({ mode: 'new', file, previewUrl: URL.createObjectURL(file) });
  });

  render();

  return {
    field: wrap,
    getStage: () => stage,
    setDisabled(disabled) {
      fileInput.disabled = disabled;
      box.querySelectorAll('button').forEach((btn) => { btn.disabled = disabled; });
    },
    destroy() {
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    },
  };
}

/** Batch option label — spells out the intake year, same as AddStudentDialog.js#formatBatchOptionLabel(). Inactive batches are never offered to a student (the caller filters), so there is no "— Inactive" suffix here. */
function formatBatchOptionLabel(batch) {
  return `${batch.label} (${batch.intake_year})`;
}

/**
 * @param {{
 *   batches?: { id: string, label: string, intake_year: number }[],
 *   email?: string,
 *   initialValues?: {
 *     full_name?: string, student_roll?: string, batch_id?: string,
 *     department?: string, avatar_url?: string|null, avatar_path?: string|null,
 *     nickname?: string, bio?: string,
 *   },
 *   isResubmission?: boolean,
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     full_name: string, student_roll: string, batch_id: string,
 *     department: string, email: string, nickname: string, bio: string,
 *     photo: { mode: 'unchanged'|'new'|'removed', file?: File },
 *     previousAvatarPath: string|null,
 *   }) => (Promise<boolean|void>|boolean|void),
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="profile-request-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape (all no-ops while a submission is
 *   in flight) — and also on a validated submit whose `onSubmit`
 *   doesn't resolve to `false`.
 */
export function createStudentProfileRequestDialog({
  batches = [],
  email = '',
  initialValues = {},
  isResubmission = false,
  onCancel,
  onSubmit,
} = {}) {
  dialogSeq += 1;
  const titleId = `profile-request-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['profile-request-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['profile-request-dialog'],
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
      style: DIALOG_STYLE,
    },
  });

  let busy = false; // true only while this dialog's own async onSubmit(values) is in flight

  function close() {
    photoField.destroy();
    overlay.remove();
  }

  overlay.addEventListener('click', (event) => {
    if (busy) return; // no in-flight submission can actually be aborted
    if (event.target === overlay) {
      close();
      onCancel?.();
    }
  });

  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      if (busy) return;
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title + intro ──
  dialog.appendChild(createElement('h3', {
    attrs: { id: titleId, style: TITLE_STYLE },
    text: isResubmission ? 'Edit & Resubmit Your Profile' : 'Create Your Student Profile',
  }));
  dialog.appendChild(createElement('p', {
    attrs: { style: INTRO_STYLE },
    text: isResubmission
      ? 'Update the details below and send your profile back for review. An administrator will verify it before it goes live.'
      : 'Tell us who you are. An administrator will verify your details before your profile is added to the directory and your account is activated.',
  }));

  // ── Fields ──
  const fieldsWrap = createElement('div', { classNames: ['profile-request-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const nameField = createTextField({
    id: `profile-request-name-${dialogSeq}`,
    label: 'Full Name',
    placeholder: 'e.g. Nusrat Jahan',
    value: initialValues.full_name || '',
    required: true,
  });
  fieldsWrap.appendChild(nameField.field);

  const rollField = createTextField({
    id: `profile-request-roll-${dialogSeq}`,
    label: 'Student Roll',
    placeholder: 'e.g. 1904029',
    value: initialValues.student_roll || '',
    required: true,
  });
  fieldsWrap.appendChild(rollField.field);

  const batchField = createSelectField({
    id: `profile-request-batch-${dialogSeq}`,
    label: 'Batch',
    placeholder: 'Select your batch…',
    options: batches.map((b) => ({ value: b.id, label: formatBatchOptionLabel(b) })),
    value: initialValues.batch_id || '',
  });
  fieldsWrap.appendChild(batchField.field);

  const departmentField = createTextField({
    id: `profile-request-department-${dialogSeq}`,
    label: 'Department',
    placeholder: 'e.g. Chemical Engineering (optional)',
    value: initialValues.department || '',
  });
  fieldsWrap.appendChild(departmentField.field);

  // 023_student_request_nickname_bio.sql — optional, no validation,
  // same createTextField() used for Department immediately above
  // (required defaults to false, so setError() below is a no-op for
  // this field too, exactly as it already is for Department).
  const nicknameField = createTextField({
    id: `profile-request-nickname-${dialogSeq}`,
    label: 'Nickname',
    placeholder: 'e.g. Nusu (optional)',
    value: initialValues.nickname || '',
  });
  fieldsWrap.appendChild(nicknameField.field);

  const emailField = createReadOnlyField({
    id: `profile-request-email-${dialogSeq}`,
    label: 'Account Email',
    value: email,
    hint: 'Taken from the account you are signed in with. An administrator uses it to verify you, and it is read from your account on the server — not from this field.',
  });
  fieldsWrap.appendChild(emailField.field);

  const photoField = createPhotoField({
    id: `profile-request-photo-${dialogSeq}`,
    initialUrl: initialValues.avatar_url || '',
    name: initialValues.full_name || '',
  });
  fieldsWrap.appendChild(photoField.field);

  // 023_student_request_nickname_bio.sql — optional, no validation,
  // last field, same relative placement as AddStudentDialog.js's own Bio.
  const bioField = createTextareaField({
    id: `profile-request-bio-${dialogSeq}`,
    label: 'Bio',
    placeholder: 'A short line about you (optional)',
    value: initialValues.bio || '',
  });
  fieldsWrap.appendChild(bioField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer ──
  const footer = createElement('div', { classNames: ['profile-request-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['profile-request-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE, () => busy);
  cancelBtn.addEventListener('click', () => {
    if (busy) return;
    close();
    onCancel?.();
  });

  const submitLabel = isResubmission ? 'Resubmit for Review' : 'Submit for Approval';
  const submitBtn = createElement('button', {
    classNames: ['profile-request-submit-btn'],
    attrs: { type: 'button' },
    text: submitLabel,
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE, () => busy);

  const textControls = [nameField, rollField, batchField, departmentField, nicknameField, bioField];

  /** Toggles the whole form's busy state while onSubmit's upload + RPC work is in flight — same recipe AddStudentDialog.js#setBusy() uses. */
  function setBusy(next) {
    busy = next;
    textControls.forEach((f) => { f.control.disabled = next; });
    photoField.setDisabled(next);
    cancelBtn.disabled = next;
    submitBtn.disabled = next;
    cancelBtn.style.cssText = next ? CANCEL_BTN_DISABLED_STYLE : CANCEL_BTN_STYLE;
    submitBtn.style.cssText = next ? SUBMIT_BTN_DISABLED_STYLE : SUBMIT_BTN_STYLE;
    submitBtn.textContent = next ? 'Submitting…' : submitLabel;
  }

  submitBtn.addEventListener('click', async () => {
    if (busy) return;

    const values = {
      full_name: nameField.control.value.trim(),
      student_roll: rollField.control.value.trim(),
      batch_id: batchField.control.value,
      department: departmentField.control.value.trim(),
      email,
      // 023_student_request_nickname_bio.sql — same "collected,
      // trimmed, never validated" treatment as department above.
      nickname: nicknameField.control.value.trim(),
      bio: bioField.control.value.trim(),
    };

    let firstInvalid = null;
    nameField.setError(null);
    rollField.setError(null);
    batchField.setError(null);

    if (!isNonEmptyString(values.full_name)) {
      nameField.setError('Please enter your full name.');
      firstInvalid = firstInvalid || nameField.control;
    }
    if (!isNonEmptyString(values.student_roll)) {
      rollField.setError('Please enter your student roll — an administrator verifies it.');
      firstInvalid = firstInvalid || rollField.control;
    }
    if (!isNonEmptyString(values.batch_id)) {
      batchField.setError('Please select your batch.');
      firstInvalid = firstInvalid || batchField.control;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return; // stay open — no onSubmit, nothing submitted
    }

    setBusy(true);

    // The calling page performs the upload + submitStudentProfileRequest()
    // work (and its own rollback), shows its own success/failure toast,
    // and resolves to a boolean: `false` keeps this dialog open with the
    // busy state cleared so the student can retry; anything else closes
    // it — same contract AddStudentDialog.js's own submit handler uses.
    const shouldClose = await onSubmit?.({
      ...values,
      photo: photoField.getStage(),
      previousAvatarPath: initialValues.avatar_path || null,
    });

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

export default createStudentProfileRequestDialog;

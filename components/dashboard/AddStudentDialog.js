/**
 * components/dashboard/AddStudentDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Student" dialog. Opened by
 * components/dashboard/StudentsPanel.js when its "+ Add Student"
 * button is clicked (Sprint 2 Phase 3 — Admin Student Manager).
 *
 * Eight fields over the real `students` schema
 * (013_batch_and_student_directory.sql): Full Name and Batch are
 * required (students.full_name / students.batch_id are both NOT
 * NULL); Nickname, Student Roll, Department, Facebook URL, Photo, and
 * Bio are all optional. Department is a plain free-text field on
 * purpose — database/README.md's own note on students.department is
 * "no fixed list", so this deliberately isn't a dropdown the way, say,
 * Subjects' Course Type is.
 *
 * FINAL ADMIN MICRO-FIX: the old plain-text "Avatar URL" field is gone
 * — replaced in place by a real staged photo upload
 * (StudentPhotoField.js, the same architecture TeacherFormDialog.js's
 * own Photo field already established). Nothing uploads to Storage
 * here; submitting stages `{ ...fields, photo: photoField.getStage() }`
 * and awaits `onSubmit`, which does the actual create-then-upload work
 * (pages/admin/AdminStudentsPage.js — a new student needs a real id
 * before a photo can be nested under one, so *that* file creates the
 * row first, unlike Teacher's own upload-before-create order; see its
 * own onAddStudentSubmit for why) and resolves to `false` to keep this
 * dialog open with the busy state cleared so the admin can retry —
 * same contract TeacherFormDialog.js's own submit handler already
 * uses; anything else closes it. `students.avatar_url` (the legacy
 * externally-hosted URL column) is untouched by this dialog either
 * way — a brand-new student added here simply never has one.
 *
 * `batches` is the full batch list (including inactive ones — see
 * AdminStudentsPage.js's own header for why an admin needs to see
 * those here), resolved by the controller and passed down the same
 * way AddSubjectDialog.js receives `semesters`. Each option's label
 * spells out the intake year and flags inactive batches inline (e.g.
 * "2021 Batch (2021) — Inactive") so an admin isn't quietly assigning
 * a student to a batch without knowing its status.
 *
 * Validation: Full Name and Batch use the same inline-error-slot
 * pattern as AddBatchDialog.js/UploadResourceDialog.js (setError(),
 * red border, first invalid field focused, dialog stays open until
 * both pass). The other five plain-text fields are genuinely optional,
 * so they use the plain, error-less field builders AddSubjectDialog.js's
 * own fields use — no validation to fail; Photo validates itself
 * inline (StudentPhotoField.js's own error slot) rather than blocking
 * submission the way Full Name/Batch do. Student Roll is trimmed to
 * `undefined`-safe empty-string here; students.service.js#createStudent()
 * is what actually turns a blank roll into NULL rather than '' (see
 * that function's own doc comment) — this dialog only trims
 * whitespace, same as every other text field below.
 *
 * Overlay/dialog chrome copied 1:1 from AddSubjectDialog.js. "Cancel",
 * the backdrop, and Escape all close without calling `onSubmit` — and,
 * while a submission is in flight (`busy`), don't close at all; same
 * "no in-flight save can actually be aborted" reasoning
 * TeacherFormDialog.js's own version already documents. No
 * services/*.service.js import — StudentsPanel.js / AdminStudentsPage.js
 * own the real write (and the photo upload) and its result.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isNonEmptyString } from '../../utils/validators.js';
import { createStudentPhotoField } from './StudentPhotoField.js';

// ── Inline style constants — copied 1:1 from AddSubjectDialog.js /
// ── UploadResourceDialog.js (error-slot recipes) — see those files'
// ── own headers for why this is inline rather than in admin.css. ──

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

const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

// FINAL ADMIN MICRO-FIX — this dialog's submit is now async (it may
// wait on a photo upload + student create), so it needs a real busy
// state for the first time; neither button had one before (the old
// submit closed synchronously). Same recipe .admin-btn:disabled
// (styles/pages/admin.css) uses, just inlined here since these two
// buttons predate that shared class and stay on their own
// applyHoverStyle() system rather than being switched over (outside
// this micro-fix's footprint).
const CANCEL_BTN_DISABLED_STYLE = `${CANCEL_BTN_STYLE}opacity:0.6;cursor:not-allowed;`;
const SUBMIT_BTN_DISABLED_STYLE = `${SUBMIT_BTN_STYLE}opacity:0.7;cursor:not-allowed;`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every dialog in this directory. `isDisabled` (FINAL ADMIN MICRO-FIX) skips both while a submission is in flight, so a stray hover can't clobber the busy style setBusy() just set — same guarded shape applyFocusStyle()'s own `isInvalid` param below already uses. */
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

/** Plain text input field builder — no error slot. For the four optional plain-text fields (Nickname, Student Roll, Department, Facebook URL); Bio uses createTextareaField and Photo uses StudentPhotoField.js's createStudentPhotoField, both below. */
function createPlainField({ id, label, placeholder, type = 'text' }) {
  const field = createElement('div', { classNames: ['add-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-student-input'],
    attrs: { id, type, placeholder: placeholder ?? '' },
  });
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/** Textarea field builder — same shape as UploadResourceDialog.js#createTextareaField(), no error slot (Bio is optional). */
function createTextareaField({ id, label, placeholder }) {
  const field = createElement('div', { classNames: ['add-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const textarea = createElement('textarea', {
    classNames: ['add-student-textarea'],
    attrs: { id, placeholder: placeholder ?? '', rows: '3' },
  });
  applyFocusStyle(textarea, TEXTAREA_STYLE, TEXTAREA_FOCUS_STYLE);

  field.appendChild(textarea);
  return { field, control: textarea };
}

/** Required text input field builder with an inline error slot — same shape as UploadResourceDialog.js#createTextField(). Used for Full Name only. */
function createRequiredTextField({ id, label, placeholder }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['add-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-student-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });

  const errorEl = createElement('p', {
    classNames: ['add-student-field-error'],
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
 * Required dropdown field builder with an inline error slot and a
 * disabled placeholder first option, so "nothing chosen" is a real,
 * detectable state — same shape as
 * UploadResourceDialog.js#createSelectField()'s `withError` branch.
 * Used for Batch only.
 */
function createRequiredSelectField({ id, label, options, placeholder }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['add-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', {
    classNames: ['add-student-select'],
    attrs: { id, 'aria-describedby': errorId },
  });

  if (placeholder) {
    select.appendChild(createElement('option', { attrs: { value: '', disabled: '' }, text: placeholder }));
  }
  options.forEach((option) => {
    const value = typeof option === 'string' ? option : option.value;
    const optionLabel = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value }, text: optionLabel }));
  });
  if (placeholder) select.value = ''; // belt-and-braces: guarantees the placeholder starts selected

  const errorEl = createElement('p', {
    classNames: ['add-student-field-error'],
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

/** Batch option label — spells out the intake year and flags inactive batches inline, so assigning a student to one is never a silent, ambiguous choice. See this file's own header. */
function formatBatchOptionLabel(batch) {
  const base = `${batch.label} (${batch.intake_year})`;
  return batch.is_active === false ? `${base} — Inactive` : base;
}

/**
 * @param {{
 *   batches?: { id: string, label: string, intake_year: number, is_active?: boolean }[],
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     full_name: string, batch_id: string, nickname: string,
 *     student_roll: string, department: string, facebook_url: string,
 *     bio: string, photo: { mode: 'unchanged'|'new'|'removed', file?: File },
 *   }) => (Promise<boolean|void>|boolean|void),
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-student-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape (all no-ops while a submission is
 *   in flight — see this file's header) — and also on a validated "Add
 *   Student" whose `onSubmit` doesn't resolve to `false`, which
 *   additionally calls `onSubmit` with the eight fields' values.
 */
export function createAddStudentDialog({ batches = [], onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-student-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-student-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-student-dialog'],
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
    if (busy) return; // no in-flight save can actually be aborted — see this file's header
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

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Student' }));

  // ── Fields: Full Name / Batch / Nickname / Student Roll /
  // ── Department / Facebook URL / Photo / Bio ──
  const fieldsWrap = createElement('div', { classNames: ['add-student-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const nameField = createRequiredTextField({
    id: `add-student-name-${dialogSeq}`,
    label: 'Full Name',
    placeholder: 'e.g. Nusrat Jahan',
  });
  fieldsWrap.appendChild(nameField.field);

  const batchField = createRequiredSelectField({
    id: `add-student-batch-${dialogSeq}`,
    label: 'Batch',
    placeholder: 'Select a batch…',
    options: batches.map((b) => ({ value: b.id, label: formatBatchOptionLabel(b) })),
  });
  fieldsWrap.appendChild(batchField.field);

  const nicknameField = createPlainField({
    id: `add-student-nickname-${dialogSeq}`,
    label: 'Nickname',
    placeholder: 'e.g. Nusu (optional)',
  });
  fieldsWrap.appendChild(nicknameField.field);

  const rollField = createPlainField({
    id: `add-student-roll-${dialogSeq}`,
    label: 'Student Roll',
    placeholder: 'e.g. 1904029 (optional)',
  });
  fieldsWrap.appendChild(rollField.field);

  const departmentField = createPlainField({
    id: `add-student-department-${dialogSeq}`,
    label: 'Department',
    placeholder: 'e.g. Chemical Engineering (optional)',
  });
  fieldsWrap.appendChild(departmentField.field);

  const facebookField = createPlainField({
    id: `add-student-facebook-${dialogSeq}`,
    label: 'Facebook URL',
    placeholder: 'https://facebook.com/… (optional)',
  });
  fieldsWrap.appendChild(facebookField.field);

  const photoField = createStudentPhotoField({
    id: `add-student-photo-${dialogSeq}`,
  });
  fieldsWrap.appendChild(photoField.field);

  const bioField = createTextareaField({
    id: `add-student-bio-${dialogSeq}`,
    label: 'Bio',
    placeholder: 'A short line about this student (optional)',
  });
  fieldsWrap.appendChild(bioField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Student ──
  const footer = createElement('div', { classNames: ['add-student-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-student-cancel-btn'],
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
    classNames: ['add-student-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Student',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE, () => busy);

  const formControls = [nameField, batchField, nicknameField, rollField, departmentField, facebookField, bioField];

  /** Toggles the whole form's busy state while onSubmit's create-then-upload work is in flight — see this file's header. */
  function setBusy(next) {
    busy = next;
    formControls.forEach((f) => { f.control.disabled = next; });
    photoField.setDisabled(next);
    cancelBtn.disabled = next;
    submitBtn.disabled = next;
    cancelBtn.style.cssText = next ? CANCEL_BTN_DISABLED_STYLE : CANCEL_BTN_STYLE;
    submitBtn.style.cssText = next ? SUBMIT_BTN_DISABLED_STYLE : SUBMIT_BTN_STYLE;
    submitBtn.textContent = next ? 'Adding…' : 'Add Student';
  }

  submitBtn.addEventListener('click', async () => {
    if (busy) return;

    const values = {
      full_name: nameField.control.value.trim(),
      batch_id: batchField.control.value,
      nickname: nicknameField.control.value.trim(),
      student_roll: rollField.control.value.trim(),
      department: departmentField.control.value.trim(),
      facebook_url: facebookField.control.value.trim(),
      bio: bioField.control.value.trim(),
    };

    let firstInvalid = null;
    nameField.setError(null);
    batchField.setError(null);

    if (!isNonEmptyString(values.full_name)) {
      nameField.setError("Please enter the student's full name.");
      firstInvalid = firstInvalid || nameField.control;
    }
    if (!isNonEmptyString(values.batch_id)) {
      batchField.setError('Please select a batch.');
      firstInvalid = firstInvalid || batchField.control;
    }

    if (firstInvalid) {
      firstInvalid.focus();
      return; // stay open — no onSubmit, nothing saved
    }

    setBusy(true);

    // pages/admin/AdminStudentsPage.js's onSubmit performs the actual
    // create-then-upload work (and its own rollback), shows its own
    // success/failure toast, and resolves to a boolean: `false` keeps
    // this dialog open with the busy state cleared so the admin can
    // retry; anything else (including no return value) closes it —
    // same contract TeacherFormDialog.js's own submit handler uses.
    const shouldClose = await onSubmit?.({ ...values, photo: photoField.getStage() });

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

export default createAddStudentDialog;

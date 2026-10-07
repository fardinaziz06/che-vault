/**
 * components/dashboard/EditStudentDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Edit Student" dialog. Opened by
 * components/dashboard/StudentsPanel.js when a row's "Edit" button is
 * clicked (Sprint 2 Phase 3 — Admin Student Manager).
 *
 * A sibling of AddStudentDialog.js: same eight fields, same
 * batches-dropdown/inactive-flagging, same validation (Full Name and
 * Batch required, same inline-error-slot pattern), same overlay/
 * dialog chrome, styling copied 1:1 from that file — see its own
 * header for the full field-by-field reasoning, unchanged here. Three
 * differences: the title reads "Edit Student", the submit button
 * reads "Save Changes", and every field is pre-filled from the
 * `student` row passed in instead of starting blank (same
 * relationship EditSubjectDialog.js already has to
 * AddSubjectDialog.js).
 *
 * FINAL ADMIN MICRO-FIX: the old plain-text "Avatar URL" field is gone
 * — replaced in place by StudentPhotoField.js, pre-populated from
 * `student.avatar_url` (already precedence-resolved by
 * services/students.service.js#_flattenBatch — the uploaded Storage
 * photo if this student has one, else their legacy avatar_url, else
 * falsy, in which case the field falls back to their initial-letter
 * avatar — see StudentPhotoField.js's own header) and `student.full_name`
 * for that same initial-letter fallback. "Replace"/"Remove" only stage
 * the change in memory; nothing uploads or deletes until "Save
 * Changes" is clicked.
 *
 * "Save Changes" validates, disables the form, and awaits `onSubmit`
 * with `{ id, ...values, photo: photoField.getStage() }` — the
 * original row's id, the edited values, and the staged photo change —
 * so the caller (pages/admin/AdminStudentsPage.js, which owns the
 * real write) knows which row to update and can perform the actual
 * upload-then-update-then-cleanup-old-photo work (and its own
 * rollback). `onSubmit` resolving to `false` keeps this dialog open
 * with the busy state cleared so the admin can retry — same contract
 * TeacherFormDialog.js's own submit handler already uses; anything
 * else closes it. `students.avatar_url` (the legacy externally-hosted
 * URL column) is never written by this dialog either way — only
 * avatar_path changes here; see StudentPhotoField.js's own header and
 * AdminStudentsPage.js's onEditSubmit for the full resolution story.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { isNonEmptyString } from '../../utils/validators.js';
import { createStudentPhotoField } from './StudentPhotoField.js';

// ── Inline style constants — copied 1:1 from AddStudentDialog.js. ──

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

// FINAL ADMIN MICRO-FIX — same busy-state addition as AddStudentDialog.js's
// own copy of these two constants; see that file's header for the
// full reasoning (this dialog's submit is now async too — it may wait
// on a photo upload/removal + student update).
const CANCEL_BTN_DISABLED_STYLE = `${CANCEL_BTN_STYLE}opacity:0.6;cursor:not-allowed;`;
const SUBMIT_BTN_DISABLED_STYLE = `${SUBMIT_BTN_STYLE}opacity:0.7;cursor:not-allowed;`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every dialog in this directory. `isDisabled` (FINAL ADMIN MICRO-FIX) skips both while a submission is in flight — see AddStudentDialog.js's own copy of this function for the full reasoning. */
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

/** Plain text input field builder with an optional initial `value` — no error slot. Same four optional plain-text fields as AddStudentDialog.js's own version. */
function createPlainField({ id, label, placeholder, type = 'text', value }) {
  const field = createElement('div', { classNames: ['edit-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['edit-student-input'],
    attrs: { id, type, placeholder: placeholder ?? '' },
  });
  input.value = value ?? '';
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/** Textarea field builder with an optional initial `value` — no error slot (Bio is optional). */
function createTextareaField({ id, label, placeholder, value }) {
  const field = createElement('div', { classNames: ['edit-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const textarea = createElement('textarea', {
    classNames: ['edit-student-textarea'],
    attrs: { id, placeholder: placeholder ?? '', rows: '3' },
  });
  textarea.value = value ?? '';
  applyFocusStyle(textarea, TEXTAREA_STYLE, TEXTAREA_FOCUS_STYLE);

  field.appendChild(textarea);
  return { field, control: textarea };
}

/** Required text input field builder with an inline error slot and an optional initial `value`. Used for Full Name only. */
function createRequiredTextField({ id, label, placeholder, value }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['edit-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['edit-student-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '', 'aria-describedby': errorId },
  });
  input.value = value ?? '';

  const errorEl = createElement('p', {
    classNames: ['edit-student-field-error'],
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
 * Required dropdown field builder with an inline error slot and an
 * optional initial `value` so the matching batch is pre-selected.
 * Used for Batch only — same shape as
 * AddStudentDialog.js#createRequiredSelectField(), plus pre-fill.
 */
function createRequiredSelectField({ id, label, options, value }) {
  const errorId = `${id}-error`;
  const field = createElement('div', { classNames: ['edit-student-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', {
    classNames: ['edit-student-select'],
    attrs: { id, 'aria-describedby': errorId },
  });
  options.forEach((option) => {
    const optionValue = typeof option === 'string' ? option : option.value;
    const optionLabel = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value: optionValue }, text: optionLabel }));
  });
  if (value !== undefined) select.value = value;

  const errorEl = createElement('p', {
    classNames: ['edit-student-field-error'],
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

/** Batch option label — copied 1:1 from AddStudentDialog.js. */
function formatBatchOptionLabel(batch) {
  const base = `${batch.label} (${batch.intake_year})`;
  return batch.is_active === false ? `${base} — Inactive` : base;
}

/**
 * @param {{
 *   student: {
 *     id: string, full_name: string, batch_id: string, nickname?: string,
 *     student_roll?: string, department?: string, facebook_url?: string,
 *     avatar_url?: string, bio?: string,
 *   },
 *   batches?: { id: string, label: string, intake_year: number, is_active?: boolean }[],
 *   onCancel?: () => void,
 *   onSubmit?: (updatedRow: {
 *     id: string, full_name: string, batch_id: string, nickname: string,
 *     student_roll: string, department: string, facebook_url: string,
 *     bio: string, photo: { mode: 'unchanged'|'new'|'removed', file?: File },
 *   }) => (Promise<boolean|void>|boolean|void),
 * }} props `student` is the row being edited — its current values
 *   pre-fill the eight fields, and its `id` is passed through via
 *   `onSubmit` so the caller knows which row to update.
 * @returns {HTMLElement} A full-viewport `<div class="edit-student-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape (all no-ops while a submission is
 *   in flight — see this file's header) — and also on a validated
 *   "Save Changes" whose `onSubmit` doesn't resolve to `false`, which
 *   additionally calls `onSubmit` with the edited row.
 */
export function createEditStudentDialog({ student = {}, batches = [], onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `edit-student-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['edit-student-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['edit-student-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Edit Student' }));

  // ── Fields: Full Name / Batch / Nickname / Student Roll /
  // ── Department / Facebook URL / Photo / Bio — each pre-filled
  // ── from `student`. ──
  const fieldsWrap = createElement('div', { classNames: ['edit-student-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const nameField = createRequiredTextField({
    id: `edit-student-name-${dialogSeq}`,
    label: 'Full Name',
    placeholder: 'e.g. Nusrat Jahan',
    value: student.full_name,
  });
  fieldsWrap.appendChild(nameField.field);

  const batchField = createRequiredSelectField({
    id: `edit-student-batch-${dialogSeq}`,
    label: 'Batch',
    options: batches.map((b) => ({ value: b.id, label: formatBatchOptionLabel(b) })),
    value: student.batch_id,
  });
  fieldsWrap.appendChild(batchField.field);

  const nicknameField = createPlainField({
    id: `edit-student-nickname-${dialogSeq}`,
    label: 'Nickname',
    placeholder: 'e.g. Nusu (optional)',
    value: student.nickname,
  });
  fieldsWrap.appendChild(nicknameField.field);

  const rollField = createPlainField({
    id: `edit-student-roll-${dialogSeq}`,
    label: 'Student Roll',
    placeholder: 'e.g. 1904029 (optional)',
    value: student.student_roll,
  });
  fieldsWrap.appendChild(rollField.field);

  const departmentField = createPlainField({
    id: `edit-student-department-${dialogSeq}`,
    label: 'Department',
    placeholder: 'e.g. Chemical Engineering (optional)',
    value: student.department,
  });
  fieldsWrap.appendChild(departmentField.field);

  const facebookField = createPlainField({
    id: `edit-student-facebook-${dialogSeq}`,
    label: 'Facebook URL',
    placeholder: 'https://facebook.com/… (optional)',
    value: student.facebook_url,
  });
  fieldsWrap.appendChild(facebookField.field);

  const photoField = createStudentPhotoField({
    id: `edit-student-photo-${dialogSeq}`,
    initialUrl: student.avatar_url,
    name: student.full_name,
  });
  fieldsWrap.appendChild(photoField.field);

  const bioField = createTextareaField({
    id: `edit-student-bio-${dialogSeq}`,
    label: 'Bio',
    placeholder: 'A short line about this student (optional)',
    value: student.bio,
  });
  fieldsWrap.appendChild(bioField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Save Changes ──
  const footer = createElement('div', { classNames: ['edit-student-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['edit-student-cancel-btn'],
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
    classNames: ['edit-student-submit-btn'],
    attrs: { type: 'button' },
    text: 'Save Changes',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE, () => busy);

  const formControls = [nameField, batchField, nicknameField, rollField, departmentField, facebookField, bioField];

  /** Toggles the whole form's busy state while onSubmit's upload/update work is in flight — see this file's header. */
  function setBusy(next) {
    busy = next;
    formControls.forEach((f) => { f.control.disabled = next; });
    photoField.setDisabled(next);
    cancelBtn.disabled = next;
    submitBtn.disabled = next;
    cancelBtn.style.cssText = next ? CANCEL_BTN_DISABLED_STYLE : CANCEL_BTN_STYLE;
    submitBtn.style.cssText = next ? SUBMIT_BTN_DISABLED_STYLE : SUBMIT_BTN_STYLE;
    submitBtn.textContent = next ? 'Saving…' : 'Save Changes';
  }

  submitBtn.addEventListener('click', async () => {
    if (busy) return;

    const values = {
      id: student.id,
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
    // upload-then-update-then-cleanup-old-photo work (and its own
    // rollback), shows its own success/failure toast, and resolves to
    // a boolean: `false` keeps this dialog open with the busy state
    // cleared so the admin can retry; anything else (including no
    // return value) closes it — same contract TeacherFormDialog.js's
    // own submit handler uses.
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

export default createEditStudentDialog;

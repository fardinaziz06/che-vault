/**
 * components/dashboard/EditSubjectDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Edit Subject" dialog. Opened by
 * components/dashboard/SubjectsPanel.js when a row's "Edit" button is
 * clicked.
 *
 * A sibling of components/dashboard/AddSubjectDialog.js: same six
 * fields (Subject Code, Subject Name, Semester, Credits, Course Type,
 * Status), same overlay/dialog chrome, same Cancel + backdrop-click +
 * Escape-to-close behaviour, styling copied 1:1 from that file. Three
 * differences: the title reads "Edit Subject", the submit button
 * reads "Save Changes", and every field is pre-filled from the
 * `subject` row passed in instead of starting blank.
 *
 * Milestone 3.3 (§3.3.2): pre-fills from the real subject row shape
 * (subject_code/name/semester_id/credits/course_type/is_active) —
 * see AddSubjectDialog.js's own header for the full reasoning behind
 * each field, unchanged here. `semesters` is threaded through the
 * same way as that file, for the Semester field's real options.
 *
 * "Save Changes" reads the six fields' current values, closes the
 * dialog, and calls `onSubmit` with `{ id, ...values }` — the
 * original row's id plus the edited values — so the caller
 * (SubjectsPanel.js / AdminAcademicPage.js, which owns the real write
 * this milestone) knows which row to update.
 *
 * Follows the same convention as AddSubjectDialog.js / SubjectsPanel.js:
 * a factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSemesterDisplayLabel } from '../../config/academic.config.js';
import { createElement } from '../../utils/dom.js';

// ── Inline style constants — copied 1:1 from AddSubjectDialog.js. ──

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
const SELECT_STYLE = `${CONTROL_BASE_STYLE}cursor:pointer;`;
const SELECT_FOCUS_STYLE = `${SELECT_STYLE}border-color:var(--teal);`;

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;

const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as AddSubjectDialog.js. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

/** Same idea as applyHoverStyle(), for a form control's focus/blur state. */
function applyFocusStyle(el, baseStyle, focusStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('focus', () => { el.style.cssText = focusStyle; });
  el.addEventListener('blur', () => { el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id/for

/** Text/number input field builder, with an optional initial `value` to pre-fill from. */
function createInputField({ id, label, placeholder, type = 'text', value }) {
  const field = createElement('div', { classNames: ['edit-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['edit-subject-input'],
    attrs: { id, type, placeholder: placeholder ?? '' },
  });
  input.value = value ?? '';
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/**
 * Dropdown field builder. `options` accepts plain strings or
 * `{value, label}` pairs (same dual-shape support
 * AddSubjectDialog.js's own version has this milestone), plus an
 * optional initial `value` so the matching <option> is pre-selected.
 * When `value` doesn't match any option (or is undefined), the
 * <select> is simply left on its first option.
 */
function createSelectField({ id, label, options, value }) {
  const field = createElement('div', { classNames: ['edit-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['edit-subject-select'], attrs: { id } });
  options.forEach((option) => {
    const optionValue = typeof option === 'string' ? option : option.value;
    const optionLabel = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value: optionValue }, text: optionLabel }));
  });
  if (value !== undefined) select.value = value;
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   subject: { id: string, subject_code?: string, name: string, semester_id: string, credits: number, course_type: string, is_active: boolean },
 *   semesters?: { id: string, label: string }[],
 *   onCancel?: () => void,
 *   onSubmit?: (updatedRow: { id: string, subject_code: string, name: string, semester_id: string, credits: number, course_type: string, is_active: boolean }) => void,
 * }} props `subject` is the row being edited — its current values
 *   pre-fill the six fields, and its `id` is passed through via
 *   `onSubmit` so the caller knows which row to update.
 * @returns {HTMLElement} A full-viewport `<div class="edit-subject-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a submitted "Save
 *   Changes", which additionally calls `onSubmit` with the edited row.
 */
export function createEditSubjectDialog({ subject = {}, semesters = [], onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `edit-subject-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['edit-subject-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['edit-subject-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Edit Subject' }));

  // ── Fields: Subject Code / Subject Name / Semester / Credits /
  // ── Course Type / Status — each pre-filled from `subject`. ──
  const fieldsWrap = createElement('div', { classNames: ['edit-subject-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const codeField = createInputField({
    id: `edit-subject-code-${dialogSeq}`,
    label: 'Subject Code',
    placeholder: 'e.g. CHE101',
    value: subject.subject_code,
  });
  fieldsWrap.appendChild(codeField.field);

  const nameField = createInputField({
    id: `edit-subject-name-${dialogSeq}`,
    label: 'Subject Name',
    placeholder: 'e.g. Engineering Chemistry',
    value: subject.name,
  });
  fieldsWrap.appendChild(nameField.field);

  const semesterField = createSelectField({
    id: `edit-subject-semester-${dialogSeq}`,
    label: 'Semester',
    options: semesters.map((s) => ({ value: s.id, label: getSemesterDisplayLabel(s) })),
    value: subject.semester_id,
  });
  fieldsWrap.appendChild(semesterField.field);

  const creditsField = createInputField({
    id: `edit-subject-credits-${dialogSeq}`,
    label: 'Credits',
    placeholder: 'e.g. 3.0',
    type: 'number',
    value: subject.credits,
  });
  fieldsWrap.appendChild(creditsField.field);

  const courseTypeField = createSelectField({
    id: `edit-subject-course-type-${dialogSeq}`,
    label: 'Course Type',
    options: ['Theory', 'Sessional'],
    value: subject.course_type,
  });
  fieldsWrap.appendChild(courseTypeField.field);

  const statusField = createSelectField({
    id: `edit-subject-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Inactive'],
    value: subject.is_active === false ? 'Inactive' : 'Active',
  });
  fieldsWrap.appendChild(statusField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Save Changes ──
  const footer = createElement('div', { classNames: ['edit-subject-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['edit-subject-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['edit-subject-submit-btn'],
    attrs: { type: 'button' },
    text: 'Save Changes',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  submitBtn.addEventListener('click', () => {
    const updatedRow = {
      id: subject.id,
      subject_code: codeField.control.value.trim(),
      name: nameField.control.value.trim(),
      semester_id: semesterField.control.value,
      credits: Number(creditsField.control.value),
      course_type: courseTypeField.control.value,
      is_active: statusField.control.value === 'Active',
    };
    close();
    onSubmit?.(updatedRow);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  setTimeout(() => codeField.control.focus(), 0);

  return overlay;
}

export default createEditSubjectDialog;

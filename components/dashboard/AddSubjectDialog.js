/**
 * components/dashboard/AddSubjectDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Subject" dialog. Opened by
 * components/dashboard/SubjectsPanel.js when its "+ Add Subject"
 * button is clicked.
 *
 * Milestone 3.3 (§3.3.2): Semester is now a real dependent select —
 * real semester UUIDs (the `semesters` prop, from
 * services/academic.service.js#getAllSemesters(), resolved by
 * pages/admin/AdminAcademicPage.js and passed down the same way
 * UploadResourceDialog.js receives its own academicStructure/
 * categoryOptions props), not this milestone's old hardcoded
 * "Semester 1"-through-8 label list. A new Course Type field (Theory/
 * Sessional, subjects.course_type) is added — the real schema has had
 * this column since 004_subjects_refinement.sql, but no dialog ever
 * collected it; SubjectsPanel.js's own Type column had nowhere to get
 * its value from until now. "Status" is unchanged in the UI (still
 * Active/Inactive) but now genuinely means `subjects.is_active`
 * (previously collected but had no column to write to, and no Status
 * column existed in the table to show it — see SubjectsPanel.js's own
 * header for the column it gained this same milestone).
 *
 * "Cancel", the backdrop, and Escape all close the dialog without
 * calling `onSubmit`. "Add Subject" reads the six fields' current
 * values, closes the dialog, and calls `onSubmit` — this file still
 * does no validation itself and doesn't know whether the write
 * succeeds; SubjectsPanel.js/AdminAcademicPage.js own that (real,
 * this milestone) write and its result.
 *
 * Follows the same convention as every other file in this directory:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (only callbacks + resolved option data come in as props), no
 * services/*.service.js imports. Styling is inline, copied 1:1 from
 * AddSemesterDialog.js / EditSemesterDialog.js, unchanged from before
 * this milestone.
 * ─────────────────────────────────────────────────────────────────
 */

import { getSemesterDisplayLabel } from '../../config/academic.config.js';
import { createElement } from '../../utils/dom.js';

// ── Inline style constants — copied 1:1 from AddSemesterDialog.js /
// ── EditSemesterDialog.js so this dialog is visually identical to
// ── the existing Semester dialogs. ──────────────────────────────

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

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as the Semester dialogs. */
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

/** Text/number input field builder. `type` defaults to 'text'; the Credits field passes 'number'. */
function createInputField({ id, label, placeholder, type = 'text' }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-subject-input'],
    attrs: { id, type, placeholder: placeholder ?? '' },
  });
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

/**
 * Dropdown field builder. `options` accepts plain strings
 * (value === label, e.g. Status/Course Type's fixed vocabularies) or
 * `{value, label}` pairs (Semester's real UUIDs) — the same
 * dual-shape support UploadResourceDialog.js's own createSelectField()
 * added this milestone, for the same reason.
 */
function createSelectField({ id, label, options }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['add-subject-select'], attrs: { id } });
  options.forEach((option) => {
    const value = typeof option === 'string' ? option : option.value;
    const optionLabel = typeof option === 'string' ? option : option.label;
    select.appendChild(createElement('option', { attrs: { value }, text: optionLabel }));
  });
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   semesters?: { id: string, label: string }[],
 *   onCancel?: () => void,
 *   onSubmit?: (values: {
 *     name: string, subject_code: string, semester_id: string,
 *     credits: number, course_type: string, is_active: boolean,
 *   }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-subject-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a submitted "Add
 *   Subject", which additionally calls `onSubmit` with the six
 *   fields' values.
 */
export function createAddSubjectDialog({ semesters = [], onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-subject-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-subject-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-subject-dialog'],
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Subject' }));

  // ── Fields: Subject Code / Subject Name / Semester / Credits / Course Type / Status ──
  const fieldsWrap = createElement('div', { classNames: ['add-subject-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const codeField = createInputField({
    id: `add-subject-code-${dialogSeq}`,
    label: 'Subject Code',
    placeholder: 'e.g. CHE101',
  });
  fieldsWrap.appendChild(codeField.field);

  const nameField = createInputField({
    id: `add-subject-name-${dialogSeq}`,
    label: 'Subject Name',
    placeholder: 'e.g. Engineering Chemistry',
  });
  fieldsWrap.appendChild(nameField.field);

  const semesterField = createSelectField({
    id: `add-subject-semester-${dialogSeq}`,
    label: 'Semester',
    options: semesters.map((s) => ({ value: s.id, label: getSemesterDisplayLabel(s) })),
  });
  fieldsWrap.appendChild(semesterField.field);

  const creditsField = createInputField({
    id: `add-subject-credits-${dialogSeq}`,
    label: 'Credits',
    placeholder: 'e.g. 3.0',
    type: 'number',
  });
  fieldsWrap.appendChild(creditsField.field);

  // New this milestone — subjects.course_type has existed since
  // 004_subjects_refinement.sql, but no dialog collected it before.
  const courseTypeField = createSelectField({
    id: `add-subject-course-type-${dialogSeq}`,
    label: 'Course Type',
    options: ['Theory', 'Sessional'],
  });
  fieldsWrap.appendChild(courseTypeField.field);

  const statusField = createSelectField({
    id: `add-subject-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Inactive'],
  });
  fieldsWrap.appendChild(statusField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Subject ──
  const footer = createElement('div', { classNames: ['add-subject-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-subject-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['add-subject-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Subject',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  submitBtn.addEventListener('click', () => {
    const values = {
      subject_code: codeField.control.value.trim(),
      name: nameField.control.value.trim(),
      semester_id: semesterField.control.value,
      credits: Number(creditsField.control.value),
      course_type: courseTypeField.control.value,
      is_active: statusField.control.value === 'Active',
    };
    close();
    onSubmit?.(values);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  setTimeout(() => codeField.control.focus(), 0);

  return overlay;
}

export default createAddSubjectDialog;

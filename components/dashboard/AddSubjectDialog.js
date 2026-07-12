/**
 * components/dashboard/AddSubjectDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Subject" dialog (Phase 3.5.4B-1 — Add Subject Dialog, UI
 * Only). Opened by components/dashboard/SubjectsPanel.js when its
 * "+ Add Subject" button is clicked, in place of the no-op callback
 * that button fired before.
 *
 * The Subjects equivalent of components/dashboard/AddSemesterDialog.js
 * at that same "UI Only" milestone (Phase 3.5.3B-1): no data fetching,
 * no CRUD, no validation, no database writes. Five plain, unvalidated
 * fields — Subject Code, Subject Name, Semester, Credits, Status.
 * "Semester" uses this milestone's own placeholder options (Semester
 * 1–8, not read from config/academic.config.js's ACADEMIC_STRUCTURE,
 * same reasoning as AddSemesterDialog.js's own Year field); "Status"
 * only has Active/Inactive, per this milestone's spec — narrower than
 * SemestersPanel's own three-option Status.
 *
 * "Cancel", the backdrop, and Escape all close the dialog the same
 * way as every other dialog in this directory. "Add Subject" (the
 * submit button) only calls back to `onSubmit` — it does NOT close
 * the dialog, read the field values, validate, or save anything,
 * since there's nothing yet to do with them (milestone spec: "'Add
 * Subject' performs no action yet"). Reading values, closing, and
 * appending a row is explicitly future-milestone work, the same way
 * AddSemesterDialog.js's own submit did nothing until Phase 3.5.3B-2
 * gave it somewhere to put the result.
 *
 * Follows the same convention as every other file in this directory:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (only callbacks come in as props), no services/*.service.js
 * imports. Styling is inline, copied 1:1 from AddSemesterDialog.js /
 * EditSemesterDialog.js (see AddSemesterDialog.js's own header for
 * why it's inline) so this dialog is visually consistent with the
 * existing Semester dialogs, per this milestone's spec ("Reuse the
 * same dialog styling used for the Semester dialogs"). Deliberately
 * not importing from those files, though — same reasoning as
 * DeleteConfirmationDialog.js: each dialog here is self-contained,
 * with its own copied style constants, rather than sharing a module.
 *
 * Phase 3.5.4B-2 (Add Subject Logic): "Add Subject" (the submit
 * button) no longer just calls back with nothing to do — it now
 * reads the five fields' current values, closes the dialog (the same
 * close() Cancel/backdrop/Escape already use), and calls `onSubmit`
 * with those raw values (e.g. `{ code, name, semester, credits,
 * status }`). Still no validation: whatever a field holds, blank or
 * not, is passed through as-is. Turning that payload into a full
 * table row (stamping an id) and appending it to the list is
 * components/dashboard/SubjectsPanel.js's job, not this dialog's —
 * this file still only knows about its own five fields.
 * ─────────────────────────────────────────────────────────────────
 */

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

// Same recipe as AddSemesterDialog.js's submit button — "Add Subject"
// is this dialog's equivalent primary action.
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

/**
 * Text/number input field builder. `type` defaults to 'text'; the
 * Credits field passes 'number'. Returns `control` (not just `field`)
 * so a future milestone can read `.value` straight off it without
 * reworking this file, the same way AddSemesterDialog.js's fields do
 * today — this milestone's own submit handler doesn't touch it yet.
 */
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

/** Dropdown field builder — same `{ field, control }` shape as createInputField() above. */
function createSelectField({ id, label, options }) {
  const field = createElement('div', { classNames: ['add-subject-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['add-subject-select'], attrs: { id } });
  options.forEach((optionLabel) => {
    select.appendChild(createElement('option', { attrs: { value: optionLabel }, text: optionLabel }));
  });
  applyFocusStyle(select, SELECT_STYLE, SELECT_FOCUS_STYLE);

  field.appendChild(select);
  return { field, control: select };
}

/**
 * @param {{
 *   onCancel?: () => void,
 *   onSubmit?: (values: { code: string, name: string, semester: string, credits: string, status: string }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-subject-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a successful "Add
 *   Subject" submit, which additionally calls `onSubmit` with the
 *   five fields' raw (unvalidated) values.
 */
export function createAddSubjectDialog({ onCancel, onSubmit } = {}) {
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Subject' }));

  // ── Fields: Subject Code / Subject Name / Semester / Credits / Status ──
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

  // Placeholder-only, per this milestone's spec ("Use placeholder
  // options") — hardcoded here rather than derived from
  // config/academic.config.js's ACADEMIC_STRUCTURE.
  const semesterField = createSelectField({
    id: `add-subject-semester-${dialogSeq}`,
    label: 'Semester',
    options: ['Semester 1', 'Semester 2', 'Semester 3', 'Semester 4', 'Semester 5', 'Semester 6', 'Semester 7', 'Semester 8'],
  });
  fieldsWrap.appendChild(semesterField.field);

  const creditsField = createInputField({
    id: `add-subject-credits-${dialogSeq}`,
    label: 'Credits',
    placeholder: 'e.g. 3.0',
    type: 'number',
  });
  fieldsWrap.appendChild(creditsField.field);

  // Two options here, not Semester's three — "Active"/"Inactive" is
  // this milestone's own spec, not SemestersPanel's Status vocabulary.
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
  // Phase 3.5.4B-2: reads the five fields' current (unvalidated)
  // values, closes the dialog the same way Cancel/backdrop/Escape do,
  // then hands those raw values up via `onSubmit`. Still no
  // validation, no database, no services — this dialog doesn't know
  // or care what the caller does with the values.
  submitBtn.addEventListener('click', () => {
    const values = {
      code: codeField.control.value,
      name: nameField.control.value,
      semester: semesterField.control.value,
      credits: creditsField.control.value,
      status: statusField.control.value,
    };
    close();
    onSubmit?.(values);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(submitBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus the first field once mounted (caller appends `overlay`
  // synchronously right after calling this factory).
  setTimeout(() => codeField.control.focus(), 0);

  return overlay;
}

export default createAddSubjectDialog;

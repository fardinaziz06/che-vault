/**
 * components/dashboard/AddSemesterDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Add Semester" dialog (Phase 3.5.3B-1 — Add Semester Dialog, UI
 * Only). Opened by components/dashboard/SemestersPanel.js when its
 * "+ Add Semester" button is clicked.
 *
 * UI only, same spirit as Phase 3.5.3A: no data fetching, no CRUD,
 * no validation, no database writes. The four fields (Semester Name,
 * Type, Academic Year, Status) are plain, unvalidated inputs —
 * "Academic Year" uses this milestone's placeholder options
 * (Year 1–4) rather than reading config/academic.config.js, since
 * nothing here persists a value for those options to ever be checked
 * against yet.
 *
 * "Cancel", the backdrop, and Escape all close the dialog the same
 * way. "Add Semester" (the submit button) only calls back to
 * `onSubmit` — it does NOT close the dialog, read the field values,
 * validate, or save anything, since there's nothing yet to do with
 * them (milestone spec: "'Add Semester' does nothing yet").
 *
 * Follows the same convention as SemestersPanel.js: a factory
 * function returning a plain HTMLElement, content-agnostic (only
 * callbacks come in as props), no services/*.service.js imports.
 * Styling is inline for the same reason SemestersPanel.js's is (see
 * that file's header) — reusing its exact surface/button recipes
 * (surface background, 14px radius, teal primary action, the
 * `.admin-profile-menu` floating-panel shadow) plus a couple of new
 * recipes for form chrome (label, input, select) sized to match the
 * same 8px control radius and 13.5–14px type scale already used by
 * buttons and table cells on this page.
 *
 * Phase 3.5.3B-2 (Add Semester Logic): "Add Semester" (the submit
 * button) no longer just calls back with nothing to do — it now
 * reads the four fields' current values, closes the dialog (the same
 * close() Cancel/backdrop/Escape already use), and calls `onSubmit`
 * with those raw values (e.g. `{ semester, type, year, status }`).
 * Still no validation: whatever a field holds, blank or not, is
 * passed through as-is. Turning that payload into a full table row
 * (stamping an id) and appending it to the list is
 * components/dashboard/SemestersPanel.js's job, not this dialog's —
 * this file still only knows about its own four fields.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants ──────────────────────────────────────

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

// Same recipe as SemestersPanel.js's "+ Add Semester" button — the
// dialog's submit button is that same primary action, just rendered
// inside the modal instead of the panel header.
const SUBMIT_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const SUBMIT_BTN_HOVER_STYLE = `${SUBMIT_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as SemestersPanel.js. */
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

function createTextField({ id, label, placeholder }) {
  const field = createElement('div', { classNames: ['add-semester-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const input = createElement('input', {
    classNames: ['add-semester-input'],
    attrs: { id, type: 'text', placeholder: placeholder ?? '' },
  });
  applyFocusStyle(input, INPUT_STYLE, INPUT_FOCUS_STYLE);

  field.appendChild(input);
  return { field, control: input };
}

function createSelectField({ id, label, options }) {
  const field = createElement('div', { classNames: ['add-semester-field'], attrs: { style: FIELD_STYLE } });
  field.appendChild(createElement('label', { attrs: { for: id, style: LABEL_STYLE }, text: label }));

  const select = createElement('select', { classNames: ['add-semester-select'], attrs: { id } });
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
 *   onSubmit?: (values: { semester: string, type: string, year: string, status: string }) => void,
 * }} props
 * @returns {HTMLElement} A full-viewport `<div class="add-semester-dialog-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on
 *   Cancel / backdrop click / Escape — and also on a successful "Add
 *   Semester" submit, which additionally calls `onSubmit` with the
 *   four fields' raw (unvalidated) values.
 */
export function createAddSemesterDialog({ onCancel, onSubmit } = {}) {
  dialogSeq += 1;
  const titleId = `add-semester-dialog-title-${dialogSeq}`;

  const overlay = createElement('div', {
    classNames: ['add-semester-dialog-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['add-semester-dialog'],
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

  // Escape closes, same as Cancel. Standard dialog behaviour — kept
  // scoped to the dialog element (not `document`) so there's no
  // global listener to leak if this panel is torn down while open.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: 'Add Semester' }));

  // ── Fields: Semester Name / Type / Academic Year / Status ──
  const fieldsWrap = createElement('div', { classNames: ['add-semester-fields'], attrs: { style: FIELDS_WRAP_STYLE } });

  const nameField = createTextField({
    id: `add-semester-name-${dialogSeq}`,
    label: 'Semester Name',
    placeholder: 'e.g. 3rd Year Odd Semester',
  });
  fieldsWrap.appendChild(nameField.field);

  const typeField = createSelectField({
    id: `add-semester-type-${dialogSeq}`,
    label: 'Type',
    options: ['Odd', 'Even'],
  });
  fieldsWrap.appendChild(typeField.field);

  // Placeholder-only, per this milestone's spec ("Use placeholder
  // options") — not derived from config/academic.config.js's
  // ACADEMIC_STRUCTURE, same reasoning as getPlaceholderSemesters()
  // in AdminAcademicPage.js.
  const yearField = createSelectField({
    id: `add-semester-year-${dialogSeq}`,
    label: 'Academic Year',
    options: ['1st Year', '2nd Year', '3rd Year', '4th Year'],
  });
  fieldsWrap.appendChild(yearField.field);

  const statusField = createSelectField({
    id: `add-semester-status-${dialogSeq}`,
    label: 'Status',
    options: ['Active', 'Planned', 'Inactive'],
  });
  fieldsWrap.appendChild(statusField.field);

  dialog.appendChild(fieldsWrap);

  // ── Footer: Cancel / Add Semester ──
  const footer = createElement('div', { classNames: ['add-semester-dialog-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['add-semester-cancel-btn'],
    attrs: { type: 'button' },
    text: 'Cancel',
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const submitBtn = createElement('button', {
    classNames: ['add-semester-submit-btn'],
    attrs: { type: 'button' },
    text: 'Add Semester',
  });
  applyHoverStyle(submitBtn, SUBMIT_BTN_STYLE, SUBMIT_BTN_HOVER_STYLE);
  // Phase 3.5.3B-2: reads the four fields' current (unvalidated)
  // values, closes the dialog the same way Cancel/backdrop/Escape do,
  // then hands those raw values up via `onSubmit`. Still no
  // validation, no database, no services — this dialog doesn't know
  // or care what the caller does with the values.
  submitBtn.addEventListener('click', () => {
    const values = {
      semester: nameField.control.value,
      type: typeField.control.value,
      year: yearField.control.value,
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
  setTimeout(() => nameField.control.focus(), 0);

  return overlay;
}

export default createAddSemesterDialog;

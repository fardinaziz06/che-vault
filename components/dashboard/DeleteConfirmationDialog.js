/**
 * components/dashboard/DeleteConfirmationDialog.js
 * ─────────────────────────────────────────────────────────────────
 * Generic "Delete X" confirmation dialog (Phase 3.5.3B-4 — Delete
 * Semester). Opened by components/dashboard/SemestersPanel.js when a
 * row's "Delete" button is clicked, in place of the no-op callback
 * that button fired before.
 *
 * A sibling of AddSemesterDialog.js / EditSemesterDialog.js: same
 * overlay/dialog chrome and the same Cancel + backdrop-click +
 * Escape-to-close behaviour, styling copied 1:1 from those files
 * (see AddSemesterDialog.js's own header for why it's inline rather
 * than living in styles/pages/admin.css). Unlike those two, this
 * dialog has no form fields — just a title, a one-line message, and
 * a Cancel / Delete footer — and its destructive button reuses the
 * red recipe already established for the row-level "Delete" buttons
 * in SemestersPanel.js, rather than Add/Edit's teal "primary action"
 * recipe.
 *
 * Deliberately content-agnostic, per the milestone spec ("If
 * appropriate, create a reusable DeleteConfirmationDialog
 * component") — it knows nothing about "semesters" specifically.
 * `entityLabel` (e.g. "Semester") builds the default title ("Delete
 * Semester"); `itemName` (e.g. "2nd Year Odd Semester") is interpolated into
 * the default message. Both `title` and `message` can also be
 * overridden outright, so a future caller (Academic Years, Subjects)
 * can reuse this same file as-is. "Cancel", the backdrop, and Escape
 * all close the dialog without calling `onConfirm`. "Delete" closes
 * the dialog the same way and then calls `onConfirm` — it does not
 * know or care what the caller does in response; removing the item
 * from wherever it lives is the caller's job (see
 * SemestersPanel.js's handleDeleteConfirm()).
 *
 * Follows the same convention as every other file in this directory:
 * a factory function returning a plain HTMLElement, content-agnostic
 * (data + callbacks come in as props), no services/*.service.js
 * imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — overlay/dialog/title/footer/Cancel
// ── copied 1:1 from AddSemesterDialog.js / EditSemesterDialog.js so
// ── this dialog is visually consistent with them. The confirm
// ── button instead reuses SemestersPanel.js's red delete-action
// ── recipe, since this is a destructive action, not a "save". ──────

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:20px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);'; // shadow copied from .admin-profile-menu

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';

const MESSAGE_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text2);line-height:1.5;';
const MESSAGE_EMPHASIS_STYLE = 'color:var(--text);font-weight:600;';

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;

// Same red recipe as SemestersPanel.js's row-level DELETE_BTN_STYLE —
// this dialog's "Delete" is that same destructive action, just
// rendered as the confirmation step instead of the table row.
const CONFIRM_BTN_STYLE = 'background:rgba(226,67,74,0.12);border:1px solid rgba(226,67,74,0.35);'
  + 'color:var(--red);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const CONFIRM_BTN_HOVER_STYLE = `${CONFIRM_BTN_STYLE}background:rgba(226,67,74,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every other dialog in this directory. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id

/**
 * @param {{
 *   entityLabel?: string,
 *   itemName?: string,
 *   title?: string,
 *   message?: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   onCancel?: () => void,
 *   onConfirm?: () => void,
 * }} props `title` defaults to `Delete ${entityLabel}`. `message` defaults
 *   to `Are you sure you want to delete "${itemName}"? This action cannot
 *   be undone.` with `itemName` emphasized — pass either those two short
 *   pieces, or an outright `title`/`message` string to override completely.
 * @returns {HTMLElement} A full-viewport `<div class="delete-confirmation-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on Cancel /
 *   backdrop click / Escape (calling `onCancel`) — and also on "Delete"
 *   (calling `onConfirm` instead). Neither callback receives arguments:
 *   the caller already knows which item it opened this dialog for.
 */
export function createDeleteConfirmationDialog({
  entityLabel = 'Item',
  itemName = '',
  title,
  message,
  confirmLabel = 'Delete',
  cancelLabel = 'Cancel',
  onCancel,
  onConfirm,
} = {}) {
  dialogSeq += 1;
  const titleId = `delete-confirmation-title-${dialogSeq}`;
  const resolvedTitle = title ?? `Delete ${entityLabel}`;

  const overlay = createElement('div', {
    classNames: ['delete-confirmation-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['delete-confirmation-dialog'],
    attrs: {
      role: 'alertdialog', // interrupts to demand a yes/no on a destructive action — distinct from Add/Edit's plain 'dialog'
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: resolvedTitle }));

  // ── Message: "Are you sure you want to delete "<itemName>"? This
  // ── action cannot be undone." with itemName emphasized — unless
  // ── the caller supplied a full `message` override. ──
  const messageEl = createElement('p', { classNames: ['delete-confirmation-message'], attrs: { style: MESSAGE_STYLE } });
  if (message !== undefined) {
    messageEl.textContent = message;
  } else {
    messageEl.appendChild(document.createTextNode('Are you sure you want to delete "'));
    messageEl.appendChild(createElement('strong', { attrs: { style: MESSAGE_EMPHASIS_STYLE }, text: itemName }));
    messageEl.appendChild(document.createTextNode('"? This action cannot be undone.'));
  }
  dialog.appendChild(messageEl);

  // ── Footer: Cancel / Delete ──
  const footer = createElement('div', { classNames: ['delete-confirmation-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['delete-confirmation-cancel-btn'],
    attrs: { type: 'button' },
    text: cancelLabel,
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const confirmBtn = createElement('button', {
    classNames: ['delete-confirmation-confirm-btn'],
    attrs: { type: 'button' },
    text: confirmLabel,
  });
  applyHoverStyle(confirmBtn, CONFIRM_BTN_STYLE, CONFIRM_BTN_HOVER_STYLE);
  // Reads no fields and validates nothing — this dialog only knows it
  // was told to confirm. Closes the same way Cancel/backdrop/Escape
  // do, then hands off to `onConfirm`; removing the item from
  // whatever list it came from is the caller's job, not this
  // dialog's.
  confirmBtn.addEventListener('click', () => {
    close();
    onConfirm?.();
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus "Cancel" once mounted — not "Delete". A destructive
  // confirmation should never fire from a stray Enter/Space press
  // right after the dialog opens (caller appends `overlay`
  // synchronously right after calling this factory).
  setTimeout(() => cancelBtn.focus(), 0);

  return overlay;
}

export default createDeleteConfirmationDialog;

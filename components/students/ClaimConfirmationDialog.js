/**
 * components/students/ClaimConfirmationDialog.js
 * ─────────────────────────────────────────────────────────────────
 * Non-destructive confirmation dialog (Sprint 2 Phase 4 — Student
 * Profile Claiming).
 *
 * CALLER — pre-launch fix #3b: this is now an ADMIN-only dialog,
 * opened by components/dashboard/ClaimRequestsPanel.js to confirm
 * approving a submitted student profile. Its original caller, a
 * "Claim this profile" button on each Student Directory card, no
 * longer exists — a student submits their own profile instead
 * (components/students/StudentProfileRequestDialog.js), so
 * StudentCard.js has no claim action left to confirm. The file stays
 * in components/students/ rather than moving to components/dashboard/:
 * it is a generic confirmation with caller-supplied title/message/
 * confirmLabel, and moving it would churn an import path for no
 * behavioural gain.
 *
 * A sibling of components/dashboard/DeleteConfirmationDialog.js: same
 * overlay/dialog chrome and the same Cancel + backdrop-click +
 * Escape-to-close behaviour, styling copied 1:1 from that file (which
 * itself copied AddSemesterDialog.js/EditSemesterDialog.js — see its
 * own header for why every dialog in this codebase is styled inline
 * rather than in a stylesheet). Unlike DeleteConfirmationDialog, this
 * is not a destructive confirmation, so:
 *   - `role="dialog"`, not `"alertdialog"` — matching AddStudentDialog.js/
 *     AddBatchDialog.js's plain `dialog` role for their own,
 *     similarly non-destructive "create" confirmations.
 *   - the confirm button reuses AddStudentDialog.js's teal
 *     SUBMIT_BTN_STYLE "primary action" recipe, not
 *     DeleteConfirmationDialog's red one.
 * Cancel still receives initial focus, though — not Confirm — the
 * same "never fire from a stray Enter/Space right after the dialog
 * opens" reasoning DeleteConfirmationDialog's own header gives,
 * applied here too: claiming isn't destructive, but it is a real,
 * only-an-admin-can-undo action, not a "Save" you'd casually redo.
 *
 * Deliberately content-agnostic like its sibling — it knows nothing
 * about `students` rows or services/*.service.js; the caller passes in
 * `studentName`, its own title/message, and an `onConfirm` callback,
 * and is the one that actually performs the write (today:
 * ClaimRequestsPanel.js -> AdminStudentsPage.js -> approveClaimRequest()),
 * same "dialog doesn't know or care what the caller does" division of
 * responsibility DeleteConfirmationDialog's header documents for
 * itself.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — overlay/dialog/title/footer/Cancel
// ── copied 1:1 from DeleteConfirmationDialog.js (itself copied from
// ── AddSemesterDialog.js/EditSemesterDialog.js). The confirm button
// ── instead reuses AddStudentDialog.js's SUBMIT_BTN_STYLE teal
// ── recipe, since claiming is a primary/positive action, not a
// ── destructive one. ────────────────────────────────────────────────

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

// Same teal recipe as AddStudentDialog.js's SUBMIT_BTN_STYLE — this
// dialog's "Claim Profile" is that same primary-action weight, just
// rendered as a confirmation step instead of a form submit.
const CONFIRM_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;'
  + 'cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const CONFIRM_BTN_HOVER_STYLE = `${CONFIRM_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` as every other dialog in this codebase. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { el.style.cssText = baseStyle; });
}

let dialogSeq = 0; // unique id suffix per dialog instance, so repeated opens never collide on id

/**
 * @param {{
 *   studentName?: string,
 *   title?: string,
 *   message?: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   onCancel?: () => void,
 *   onConfirm?: () => void,
 * }} props `title` defaults to `'Request to claim this profile?'`.
 *   `message` defaults to an explanation naming `studentName`
 *   (emphasized) and stating what requesting does — pass either that
 *   one short piece, or an outright `title`/`message` string to
 *   override completely. Pre-launch fix #3: both defaults now
 *   describe *submitting a request*, not an immediate claim — see
 *   StudentsPage.js for the confirmLabel override ('Submit Request')
 *   this dialog is actually shown with today.
 * @returns {HTMLElement} A full-viewport `<div class="claim-confirmation-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on Cancel /
 *   backdrop click / Escape (calling `onCancel`) — and also on confirm
 *   (calling `onConfirm` instead). Neither callback receives
 *   arguments: the caller already knows which student it opened this
 *   dialog for.
 */
export function createClaimConfirmationDialog({
  studentName = '',
  title,
  message,
  confirmLabel = 'Submit Request',
  cancelLabel = 'Cancel',
  onCancel,
  onConfirm,
} = {}) {
  dialogSeq += 1;
  const titleId = `claim-confirmation-title-${dialogSeq}`;
  const resolvedTitle = title ?? 'Request to claim this profile?';

  const overlay = createElement('div', {
    classNames: ['claim-confirmation-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['claim-confirmation-dialog'],
    attrs: {
      role: 'dialog', // non-destructive confirmation — distinct from DeleteConfirmationDialog's 'alertdialog'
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
  // (not `document`) so there's no global listener to leak if the
  // page this dialog was opened from is torn down while it's open.
  dialog.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
      onCancel?.();
    }
  });

  // ── Title ──
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: resolvedTitle }));

  // ── Message: "Are you sure you want to claim "<studentName>" as
  // ── your own profile? This sends a request for an admin to
  // ── review — your account won't be linked to this entry until
  // ── they approve it." with studentName emphasized — unless the
  // ── caller supplied a full `message` override. Pre-launch fix #3:
  // ── previously said claiming was immediate and only an admin
  // ── could undo it; now correctly describes a reviewable request. ──
  const messageEl = createElement('p', { classNames: ['claim-confirmation-message'], attrs: { style: MESSAGE_STYLE } });
  if (message !== undefined) {
    messageEl.textContent = message;
  } else {
    messageEl.appendChild(document.createTextNode('Are you sure you want to claim "'));
    messageEl.appendChild(createElement('strong', { attrs: { style: MESSAGE_EMPHASIS_STYLE }, text: studentName }));
    messageEl.appendChild(document.createTextNode('" as your own profile? This sends a request for an admin to review \u2014 your account won\u2019t be linked to this entry until they approve it.'));
  }
  dialog.appendChild(messageEl);

  // ── Footer: Cancel / confirm ──
  const footer = createElement('div', { classNames: ['claim-confirmation-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['claim-confirmation-cancel-btn'],
    attrs: { type: 'button' },
    text: cancelLabel,
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const confirmBtn = createElement('button', {
    classNames: ['claim-confirmation-confirm-btn'],
    attrs: { type: 'button' },
    text: confirmLabel,
  });
  applyHoverStyle(confirmBtn, CONFIRM_BTN_STYLE, CONFIRM_BTN_HOVER_STYLE);
  // Reads no fields and validates nothing — this dialog only knows it
  // was told to confirm. Closes the same way Cancel/backdrop/Escape
  // do, then hands off to `onConfirm`; actually performing the write
  // and refreshing whatever list this was opened from is the caller's
  // job, not this dialog's (see ClaimRequestsPanel.js#handleApproveClick()
  // -> AdminStudentsPage.js#onApproveConfirm).
  confirmBtn.addEventListener('click', () => {
    close();
    onConfirm?.();
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus "Cancel" once mounted — not "Claim Profile". Not a
  // destructive action, but still one only an admin can undo, so a
  // stray Enter/Space right after the dialog opens should never fire
  // it — same reasoning DeleteConfirmationDialog applies to its own
  // "Delete". Caller appends `overlay` synchronously right after
  // calling this factory.
  setTimeout(() => cancelBtn.focus(), 0);

  return overlay;
}

export default createClaimConfirmationDialog;

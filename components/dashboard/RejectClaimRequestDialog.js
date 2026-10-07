/**
 * components/dashboard/RejectClaimRequestDialog.js
 * ─────────────────────────────────────────────────────────────────
 * "Reject this claim request?" confirmation dialog — pre-launch fix
 * #3 (Admin-Approved Profile Claim Requests). Opened by
 * components/dashboard/ClaimRequestsPanel.js when a pending request's
 * "Reject" button is clicked.
 *
 * A sibling of components/dashboard/DeleteConfirmationDialog.js /
 * components/students/ClaimConfirmationDialog.js: same overlay/dialog
 * chrome, the same Cancel + backdrop-click + Escape-to-close
 * behaviour, and the same red "destructive-ish" confirm-button recipe
 * DeleteConfirmationDialog uses (styling copied 1:1 from that file) —
 * rejecting isn't literally destructive (nothing is deleted; the
 * requester can submit a fresh request afterward, per
 * database/migrations/020_student_profile_claim_requests.sql's own
 * "a rejected request doesn't block a new one" design), but it is a
 * firm "no" to what the requester asked for, closer to that weight
 * than to Approve's positive/teal one.
 *
 * The one thing neither sibling dialog has: an optional reason
 * `<textarea>` — this phase's own brief says a rejection reason is
 * optional, so leaving it blank and confirming is completely valid;
 * nothing here requires text before enabling "Reject". `onConfirm`
 * is called with that field's trimmed value (or `''` if left blank),
 * not stored or validated by this dialog itself — same
 * content-agnostic split of responsibility as its siblings:
 * ClaimRequestsPanel.js is the one that actually calls
 * rejectClaimRequest(requestId, reason) in response.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants — overlay/dialog/title/footer/Cancel/
// ── confirm copied 1:1 from DeleteConfirmationDialog.js. FIELD_*
// ── (the one addition) matches AddStudentDialog.js's own text-input
// ── recipe, swapped to a <textarea> for a multi-line reason. ───────

const OVERLAY_STYLE = 'position:fixed;inset:0;background:rgba(6,10,16,0.72);'
  + 'display:flex;align-items:center;justify-content:center;padding:20px;z-index:1000;';

const DIALOG_STYLE = 'width:100%;max-width:440px;max-height:calc(100vh - 40px);overflow-y:auto;'
  + 'background:var(--surface);border:1px solid var(--border2);border-radius:14px;'
  + 'padding:24px;display:flex;flex-direction:column;gap:20px;'
  + 'box-shadow:0 12px 32px rgba(0,0,0,0.45);';

const TITLE_STYLE = 'font-family:var(--ff-display);font-size:18px;font-weight:600;color:var(--text);';

const MESSAGE_STYLE = 'font-family:var(--ff-body);font-size:14px;color:var(--text2);line-height:1.5;';
const MESSAGE_EMPHASIS_STYLE = 'color:var(--text);font-weight:600;';

const FIELD_WRAP_STYLE = 'display:flex;flex-direction:column;gap:6px;';
const FIELD_LABEL_STYLE = 'font-family:var(--ff-body);font-size:12.5px;font-weight:600;color:var(--text2);';
const FIELD_TEXTAREA_STYLE = 'font-family:var(--ff-body);font-size:13.5px;color:var(--text);'
  + 'background:var(--bg2);border:1px solid var(--border2);border-radius:8px;'
  + 'padding:9px 12px;resize:vertical;min-height:64px;width:100%;box-sizing:border-box;';

const FOOTER_STYLE = 'display:flex;align-items:center;justify-content:flex-end;gap:10px;flex-wrap:wrap;';

const CANCEL_BTN_STYLE = 'background:transparent;border:1px solid var(--border2);color:var(--text2);'
  + 'font-weight:600;font-size:13.5px;border-radius:8px;padding:9px 16px;cursor:pointer;'
  + 'transition:background 0.15s ease,color 0.15s ease;white-space:nowrap;';
const CANCEL_BTN_HOVER_STYLE = `${CANCEL_BTN_STYLE}background:var(--bg3);color:var(--text);`;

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
 *   requesterName?: string,
 *   studentName?: string,
 *   title?: string,
 *   message?: string,
 *   confirmLabel?: string,
 *   cancelLabel?: string,
 *   onCancel?: () => void,
 *   onConfirm?: (reason: string) => void,
 * }} props `title` defaults to `'Reject this claim request?'`. `message`
 *   defaults to an explanation naming `requesterName` and `studentName`
 *   (both emphasized) — pass either those two short pieces, or an
 *   outright `title`/`message` string to override completely.
 * @returns {HTMLElement} A full-viewport `<div class="reject-claim-overlay">`.
 *   Append it to the DOM to show the dialog; it removes itself on Cancel /
 *   backdrop click / Escape (calling `onCancel`) — and also on "Reject"
 *   (calling `onConfirm(reason)` instead, `reason` the textarea's
 *   trimmed value, `''` if left blank).
 */
export function createRejectClaimRequestDialog({
  requesterName = '',
  studentName = '',
  title,
  message,
  confirmLabel = 'Reject Request',
  cancelLabel = 'Cancel',
  onCancel,
  onConfirm,
} = {}) {
  dialogSeq += 1;
  const titleId = `reject-claim-title-${dialogSeq}`;
  const reasonFieldId = `reject-claim-reason-${dialogSeq}`;
  const resolvedTitle = title ?? 'Reject this claim request?';

  const overlay = createElement('div', {
    classNames: ['reject-claim-overlay'],
    attrs: { style: OVERLAY_STYLE },
  });

  const dialog = createElement('div', {
    classNames: ['reject-claim-dialog'],
    attrs: {
      role: 'dialog', // a firm "no", not an irrecoverable one — same non-destructive role ClaimConfirmationDialog.js uses for its own "yes"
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
  dialog.appendChild(createElement('h3', { attrs: { id: titleId, style: TITLE_STYLE }, text: resolvedTitle }));

  // ── Message: "Reject <requesterName>'s request to claim
  // ── "<studentName>"? They'll be able to submit a new request
  // ── afterward if this was a mistake." with both names emphasized —
  // ── unless the caller supplied a full `message` override. ──
  const messageEl = createElement('p', { classNames: ['reject-claim-message'], attrs: { style: MESSAGE_STYLE } });
  if (message !== undefined) {
    messageEl.textContent = message;
  } else {
    messageEl.appendChild(document.createTextNode('Reject '));
    messageEl.appendChild(createElement('strong', { attrs: { style: MESSAGE_EMPHASIS_STYLE }, text: requesterName }));
    messageEl.appendChild(document.createTextNode('\u2019s request to claim "'));
    messageEl.appendChild(createElement('strong', { attrs: { style: MESSAGE_EMPHASIS_STYLE }, text: studentName }));
    messageEl.appendChild(document.createTextNode('"? They\u2019ll be able to submit a new request afterward if this was a mistake.'));
  }
  dialog.appendChild(messageEl);

  // ── Optional reason field — this phase's own brief: "optionally
  // ── provide a rejection reason." Left blank and confirmed is a
  // ── completely valid path; nothing here requires text. ──
  const fieldWrap = createElement('div', { classNames: ['reject-claim-field'], attrs: { style: FIELD_WRAP_STYLE } });
  fieldWrap.appendChild(createElement('label', {
    attrs: { for: reasonFieldId, style: FIELD_LABEL_STYLE },
    text: 'Reason (optional)',
  }));
  const reasonInput = createElement('textarea', {
    classNames: ['reject-claim-reason-input'],
    attrs: {
      id: reasonFieldId,
      rows: '3',
      placeholder: 'Let them know why, if it helps — e.g. "Roll number doesn\u2019t match our records."',
      style: FIELD_TEXTAREA_STYLE,
    },
  });
  fieldWrap.appendChild(reasonInput);
  dialog.appendChild(fieldWrap);

  // ── Footer: Cancel / Reject ──
  const footer = createElement('div', { classNames: ['reject-claim-footer'], attrs: { style: FOOTER_STYLE } });

  const cancelBtn = createElement('button', {
    classNames: ['reject-claim-cancel-btn'],
    attrs: { type: 'button' },
    text: cancelLabel,
  });
  applyHoverStyle(cancelBtn, CANCEL_BTN_STYLE, CANCEL_BTN_HOVER_STYLE);
  cancelBtn.addEventListener('click', () => {
    close();
    onCancel?.();
  });

  const confirmBtn = createElement('button', {
    classNames: ['reject-claim-confirm-btn'],
    attrs: { type: 'button' },
    text: confirmLabel,
  });
  applyHoverStyle(confirmBtn, CONFIRM_BTN_STYLE, CONFIRM_BTN_HOVER_STYLE);
  // Reads exactly one field (the reason textarea) and validates
  // nothing else — an empty reason is valid, per this phase's own
  // "optional" requirement. Closes the same way Cancel/backdrop/
  // Escape do, then hands off to `onConfirm`; actually calling
  // rejectClaimRequest() and refreshing the panel is the caller's
  // job, not this dialog's (see ClaimRequestsPanel.js).
  confirmBtn.addEventListener('click', () => {
    const reason = reasonInput.value.trim();
    close();
    onConfirm?.(reason);
  });

  footer.appendChild(cancelBtn);
  footer.appendChild(confirmBtn);
  dialog.appendChild(footer);

  overlay.appendChild(dialog);

  // Focus "Cancel" once mounted — not the reason field or "Reject" —
  // same "never fire a real action from a stray Enter/Space right
  // after the dialog opens" reasoning every sibling dialog in this
  // codebase applies to its own confirm button.
  setTimeout(() => cancelBtn.focus(), 0);

  return overlay;
}

export default createRejectClaimRequestDialog;

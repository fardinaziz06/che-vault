/**
 * components/students/ProfileRequestStatus.js
 * ─────────────────────────────────────────────────────────────────
 * The student's own view of their profile-request state (pre-launch
 * fix #3b — Student-Submitted Profile Onboarding). ONE component,
 * rendering ONE of four states from the ONE row
 * services/students.service.js#getMyProfileRequest() returns:
 *
 *   no request  -> "Create Your Student Profile"   + [Create] action
 *   pending     -> "Profile Approval Pending"      + what was submitted
 *   rejected    -> "Profile Request Declined"      + reason, + [Edit & Resubmit]
 *   approved    -> null (nothing to show — the caller renders the real
 *                  claimed profile instead)
 *
 * Shared deliberately by pages/students/StudentsPage.js (as a banner
 * above the directory) and pages/account/AccountPage.js (as a card in
 * the "Student Directory Profile" section), because this phase's own
 * §12 requires exactly that: "there must be one consistent source of
 * truth for request status" and "avoid contradictory states between
 * Account, Vault, Students Directory, and Admin Student Manager." Two
 * hand-written copies of this copy would be two places for those
 * states to drift apart; this is one.
 *
 * Styled inline rather than through a stylesheet — unlike its
 * neighbours StudentCard.js/StudentToolbar.js, which live only on the
 * Students page and use styles/pages/students.css. This component
 * renders on two pages that load two different stylesheets
 * (students.css and account.css — see each page's own index.html), so
 * a class-based version would mean the same rules duplicated in both
 * files and free to drift; inline is the same choice every component
 * shared across differently-styled surfaces in this codebase already
 * makes (see components/dashboard/*.js). Class names are still set on
 * every element as stable hooks for tests and future styling.
 *
 * Content-agnostic per components/README.md: no services/*.service.js
 * import. The caller passes the request row in and handles both
 * actions — opening
 * components/students/StudentProfileRequestDialog.js, performing the
 * upload + RPC, and refreshing.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

// ── Inline style constants ────────────────────────────────────────

const BASE_STYLE = 'display:flex;flex-direction:column;gap:12px;padding:18px 20px;border-radius:12px;';

const BANNER_STYLE = `${BASE_STYLE}margin:0 0 20px;`;
const CARD_STYLE = BASE_STYLE;

const TONE_NEUTRAL = 'border:1px dashed var(--border2);background:var(--surface);';
const TONE_PENDING = 'border:1px solid rgba(239,159,39,0.35);background:rgba(239,159,39,0.08);';
const TONE_DECLINED = 'border:1px solid rgba(226,67,74,0.35);background:rgba(226,67,74,0.08);';

const HEAD_STYLE = 'display:flex;align-items:flex-start;gap:12px;';
const ICON_STYLE = 'font-size:20px;line-height:1.3;flex-shrink:0;';
const HEADING_STYLE = 'font-family:var(--ff-display);font-size:15.5px;font-weight:600;color:var(--text);';
const MESSAGE_STYLE = 'font-family:var(--ff-body);font-size:13.5px;color:var(--text2);line-height:1.5;';
const REASON_STYLE = 'font-family:var(--ff-body);font-size:13px;color:var(--text2);line-height:1.5;'
  + 'font-style:italic;padding:10px 12px;border-radius:8px;background:var(--bg3);'
  + 'border:1px solid var(--border);';

const SUMMARY_STYLE = 'display:flex;flex-wrap:wrap;gap:8px;';
const PILL_STYLE = 'display:inline-flex;align-items:center;font-family:var(--ff-mono);font-size:10.5px;'
  + 'letter-spacing:0.04em;text-transform:uppercase;padding:3px 9px;border-radius:999px;'
  + 'border:1px solid var(--border2);color:var(--text3);white-space:nowrap;';

const ACTIONS_STYLE = 'display:flex;align-items:center;gap:10px;flex-wrap:wrap;';
const PRIMARY_BTN_STYLE = 'background:rgba(93,202,165,0.12);border:1px solid rgba(93,202,165,0.35);'
  + 'color:var(--teal);font-family:var(--ff-body);font-weight:600;font-size:13.5px;'
  + 'border-radius:8px;padding:9px 16px;cursor:pointer;transition:background 0.15s ease;white-space:nowrap;';
const PRIMARY_BTN_HOVER_STYLE = `${PRIMARY_BTN_STYLE}background:rgba(93,202,165,0.2);`;

/** Swaps an element's inline style on mouseenter/mouseleave — same JS stand-in for `:hover` used across this codebase. */
function applyHoverStyle(el, baseStyle, hoverStyle) {
  el.style.cssText = baseStyle;
  el.addEventListener('mouseenter', () => { if (!el.disabled) el.style.cssText = hoverStyle; });
  el.addEventListener('mouseleave', () => { if (!el.disabled) el.style.cssText = baseStyle; });
}

/** "Roll 1904029" · "2021 Batch" · "Chemical Engineering" — one pill per piece that exists, skipping the rest. Same tolerant composite formatting ClaimRequestsPanel.js#describeStudent() uses. */
function buildSubmittedSummary(request) {
  const bits = [];
  if (request.display_full_name) bits.push(request.display_full_name);
  if (request.display_student_roll) bits.push(`Roll ${request.display_student_roll}`);
  if (request.display_batch_label) bits.push(request.display_batch_label);
  if (request.display_department) bits.push(request.display_department);
  if (!bits.length) return null;

  const wrap = createElement('div', { classNames: ['profile-request-summary'], attrs: { style: SUMMARY_STYLE } });
  bits.forEach((bit) => wrap.appendChild(createElement('span', {
    classNames: ['profile-request-summary-pill'],
    attrs: { style: PILL_STYLE },
    text: bit,
  })));
  return wrap;
}

/**
 * @param {{
 *   request?: {
 *     status: 'pending'|'approved'|'rejected',
 *     rejection_reason?: string|null,
 *     display_full_name?: string|null,
 *     display_student_roll?: string|null,
 *     display_batch_label?: string|null,
 *     display_department?: string|null,
 *   } | null,
 *   variant?: 'banner'|'card',
 *   onCreate?: () => void,                 // "Create Your Student Profile"
 *   onResubmit?: (request: object) => void, // "Edit & Resubmit" after a rejection
 * }} props
 * @returns {HTMLElement|null} null when the request is already
 *   approved — the caller shows the real claimed profile in that case,
 *   never this.
 */
export function createProfileRequestStatus({
  request = null,
  variant = 'banner',
  onCreate,
  onResubmit,
} = {}) {
  if (request && request.status === 'approved') return null;

  const status = request?.status ?? 'none';
  const tone = status === 'pending' ? TONE_PENDING : status === 'rejected' ? TONE_DECLINED : TONE_NEUTRAL;

  const el = createElement('section', {
    classNames: ['profile-request-status', `profile-request-status--${status}`],
    attrs: {
      role: 'status',
      'aria-label': 'Student profile status',
      style: (variant === 'card' ? CARD_STYLE : BANNER_STYLE) + tone,
    },
  });

  const copy = {
    none: {
      icon: '🪪',
      heading: 'Create Your Student Profile',
      message: 'Submit your student details for administrator approval. Once approved, your profile joins the directory and your account unlocks academic resources.',
    },
    pending: {
      icon: '⏳',
      heading: 'Profile Approval Pending',
      message: 'Your profile is waiting for administrator approval. You will get access to members-only resources once it is approved.',
    },
    rejected: {
      icon: '✕',
      heading: 'Profile Request Declined',
      message: 'An administrator declined your profile request. You can correct the details and submit it again.',
    },
  }[status];

  const head = createElement('div', { classNames: ['profile-request-status-head'], attrs: { style: HEAD_STYLE } });
  head.appendChild(createElement('span', {
    classNames: ['profile-request-status-icon'],
    attrs: { 'aria-hidden': 'true', style: ICON_STYLE },
    text: copy.icon,
  }));
  const headText = createElement('div', { attrs: { style: 'display:flex;flex-direction:column;gap:6px;min-width:0;' } });
  headText.appendChild(createElement('p', {
    classNames: ['profile-request-status-heading'],
    attrs: { style: HEADING_STYLE },
    text: copy.heading,
  }));
  headText.appendChild(createElement('p', {
    classNames: ['profile-request-status-message'],
    attrs: { style: MESSAGE_STYLE },
    text: copy.message,
  }));
  head.appendChild(headText);
  el.appendChild(head);

  // What was submitted — shown for pending and rejected alike, so the
  // student can see exactly what an admin is looking at (and, after a
  // rejection, what needs fixing) without reopening the form.
  if (request) {
    const summary = buildSubmittedSummary(request);
    if (summary) el.appendChild(summary);
  }

  if (status === 'rejected' && request?.rejection_reason) {
    el.appendChild(createElement('p', {
      classNames: ['profile-request-status-reason'],
      attrs: { style: REASON_STYLE },
      text: `Reason: ${request.rejection_reason}`,
    }));
  }

  // Pending shows no action at all — duplicate submission is blocked at
  // the database layer too (idx_claim_requests_one_pending_per_requester,
  // 020), but offering a button that can only ever fail would be worse
  // than offering none.
  if (status === 'none' || status === 'rejected') {
    const actions = createElement('div', { classNames: ['profile-request-status-actions'], attrs: { style: ACTIONS_STYLE } });
    const btn = createElement('button', {
      classNames: ['profile-request-status-action'],
      attrs: { type: 'button' },
      text: status === 'rejected' ? 'Edit & Resubmit' : 'Create Your Student Profile',
    });
    applyHoverStyle(btn, PRIMARY_BTN_STYLE, PRIMARY_BTN_HOVER_STYLE);
    btn.addEventListener('click', () => {
      if (status === 'rejected') onResubmit?.(request);
      else onCreate?.();
    });
    actions.appendChild(btn);
    el.appendChild(actions);
  }

  return el;
}

export default createProfileRequestStatus;

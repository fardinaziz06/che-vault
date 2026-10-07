/**
 * components/dashboard/ClaimRequestsPanel.js
 * ─────────────────────────────────────────────────────────────────
 * Pre-launch fix #3 (Admin-Approved Profile Claim Requests), reshaped
 * by #3b (Student-Submitted Profile Onboarding). The "Requests" tab's
 * actual content in pages/admin/AdminStudentsPage.js — Admin/Super
 * Admin reviews every submitted student profile here: approve (which
 * CREATES the official students row from the submitted data, or links
 * an existing row with the same batch + roll, then claims it) or
 * reject (optionally with a reason), via
 * database/migrations/021_student_profile_requests.sql's RPCs. Neither
 * RPC is called from this file directly — same onAction/onActionConfirm
 * split every sibling panel in this directory (StudentsPanel.js's
 * onDelete/onDeleteConfirm, onRemoveClaim/onRemoveClaimConfirm)
 * already uses: this panel only ever calls back into
 * AdminStudentsPage.js, which does the real approveClaimRequest()/
 * rejectClaimRequest() call and refreshes.
 *
 * WHAT #3b CHANGED HERE — the tab, its two sections, its card shape
 * and every callback are the same; what a pending card SHOWS is not.
 * It used to read "<requester> wants to claim: <existing student>",
 * because the request was a pointer at a row an admin could already
 * look up. A request is now an application, so the card shows the
 * submitted profile itself — photo, name, roll, batch, department,
 * account email — which is the whole point: "Admin must be able to
 * inspect the submitted information before approval" (this phase's
 * own §9), and after approval that information IS the official record.
 *
 * It also flags the one case an admin must not approve blindly:
 * `matches_existing_student` (021's view) means the submitted batch +
 * roll already belongs to a directory record, so approving LINKS this
 * account to that row rather than creating a new one — and leaves that
 * row's own columns untouched, since an official record is admin-owned
 * and an application is not an edit to it (see
 * approve_claim_request()'s own header). The card says both, and names
 * the row, rather than leaving the admin to discover it afterward.
 *
 * Cards, not a table, unlike StudentsPanel.js/BatchesPanel.js/
 * SubjectsPanel.js: a profile request isn't a flat row of attributes,
 * it's a whole submitted profile plus a decision — the review queues this
 * most resembles elsewhere in typical admin UIs read better as
 * one-decision-per-card than as table columns, and this table's
 * review queue is expected to stay short (bounded by how many
 * students sign up faster than admins review them), so a table's
 * "many rows, quickly scannable columns" strength isn't the thing
 * that matters here.
 *
 * Two sections: PENDING (actionable — Approve/Reject) and Recently
 * Reviewed (read-only history, newest first, capped — see
 * HISTORY_LIMIT below) — same "one fetch, this component decides how
 * to group it" shape AdminStudentsPage.js already hands its other
 * two tabs' panels (getStudents()/getBatches() both returning
 * everything regardless of which tab is active).
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, removeChildren } from '../../utils/dom.js';
import { createEmptyState } from '../common/EmptyState.js';
import { createClaimConfirmationDialog } from '../students/ClaimConfirmationDialog.js';
import { createRejectClaimRequestDialog } from './RejectClaimRequestDialog.js';

// ── Inline style constants — panel/header recipes copied 1:1 from
// ── StudentsPanel.js. CARD_*/PILL_* are this file's own — no
// ── existing "one decision per card" recipe to copy from. ──────────

const PANEL_STYLE = 'background:var(--surface);border:1px solid var(--border);'
  + 'border-radius:14px;padding:20px;display:flex;flex-direction:column;gap:16px;';

const HEADER_STYLE = 'display:flex;align-items:center;justify-content:space-between;'
  + 'gap:12px;flex-wrap:wrap;';

const HEADER_TITLE_STYLE = 'font-family:var(--ff-display);font-size:17px;font-weight:600;color:var(--text);';

const SECTION_LABEL_STYLE = 'font-family:var(--ff-mono);font-size:11px;letter-spacing:0.06em;'
  + 'text-transform:uppercase;color:var(--text3);font-weight:500;margin:0;';

const LIST_STYLE = 'display:flex;flex-direction:column;gap:10px;';

const CARD_STYLE = 'display:flex;align-items:flex-start;justify-content:space-between;gap:16px;'
  + 'flex-wrap:wrap;padding:14px 16px;border-radius:10px;border:1px solid var(--border);'
  + 'background:var(--bg2);';

const CARD_BODY_STYLE = 'display:flex;flex-direction:column;gap:4px;min-width:0;flex:1 1 220px;';
const CARD_LINE_STYLE = 'font-size:14px;color:var(--text);';
const CARD_SUBLINE_STYLE = 'font-size:12.5px;color:var(--text3);';
const CARD_ACTIONS_STYLE = 'display:flex;align-items:center;gap:8px;flex-shrink:0;';

const PILL_BASE_STYLE = 'display:inline-flex;align-items:center;font-family:var(--ff-mono);'
  + 'font-size:10.5px;letter-spacing:0.04em;text-transform:uppercase;'
  + 'padding:3px 9px;border-radius:999px;border:1px solid transparent;white-space:nowrap;';
const PILL_APPROVED_STYLE = `${PILL_BASE_STYLE}color:var(--teal);border-color:rgba(93,202,165,0.35);background:rgba(93,202,165,0.12);`;
const PILL_REJECTED_STYLE = `${PILL_BASE_STYLE}color:var(--red);border-color:rgba(226,67,74,0.35);background:rgba(226,67,74,0.12);`;

const REASON_STYLE = 'font-size:12.5px;color:var(--text2);font-style:italic;';

// ── #3b additions: the submitted-profile detail layout. A definition
// ── list rather than a prose sentence, because an admin is checking
// ── field-by-field against something (a class roster, an email) — the
// ── same reason pages/account/AccountPage.js renders its own account
// ── fields as a <dl> instead of a paragraph. ─────────────────────────

const CARD_TOP_STYLE = 'display:flex;align-items:flex-start;gap:14px;min-width:0;flex:1 1 260px;';
const PHOTO_STYLE = 'width:52px;height:52px;border-radius:50%;object-fit:cover;flex-shrink:0;'
  + 'border:1px solid var(--border2);';
const PHOTO_FALLBACK_STYLE = 'width:52px;height:52px;border-radius:50%;flex-shrink:0;'
  + 'display:flex;align-items:center;justify-content:center;background:var(--bg3);'
  + 'border:1px solid var(--border2);color:var(--text3);font-family:var(--ff-display);'
  + 'font-size:19px;font-weight:600;';
const NAME_STYLE = 'font-family:var(--ff-display);font-size:15px;font-weight:600;color:var(--text);';
const FIELDS_STYLE = 'display:grid;grid-template-columns:auto 1fr;gap:3px 12px;margin:8px 0 0;';
const FIELD_LABEL_STYLE = 'font-family:var(--ff-mono);font-size:10.5px;letter-spacing:0.04em;'
  + 'text-transform:uppercase;color:var(--text3);margin:0;align-self:center;';
const FIELD_VALUE_STYLE = 'font-size:13px;color:var(--text2);margin:0;word-break:break-word;';
const NOTICE_STYLE = 'font-size:12.5px;color:var(--amber, #ef9f27);line-height:1.45;margin:10px 0 0;'
  + 'padding:8px 10px;border-radius:8px;border:1px solid rgba(239,159,39,0.35);'
  + 'background:rgba(239,159,39,0.08);';

// Recently Reviewed is history, not a queue to work through — capped
// so this tab never grows unbounded as more requests get reviewed
// over time. Every PENDING request is always shown in full, uncapped
// — that section is exactly the queue an admin needs to clear.
const HISTORY_LIMIT = 20;

/** Formats an ISO timestamp the same short, locale-formatted way this admin console's other recent-activity displays already do. */
function formatDateTime(iso) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(undefined, {
      year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
    });
  } catch {
    return '—';
  }
}

/** "<full_name> — Roll <roll> · <batch> · <department>", skipping any piece that's missing — same tolerant composite formatting StudentsPanel.js's own formatBatchLabel() uses. Reads the view's display_* columns (021), which COALESCE the submitted values over the official row's, so a self-submitted request and a legacy 020-era one both describe correctly. */
function describeStudent(request) {
  const name = request.display_full_name || request.student_full_name || 'Unnamed student';
  const bits = [];
  const roll = request.display_student_roll || request.student_roll;
  const batch = request.display_batch_label || request.student_batch_label;
  const department = request.display_department || request.student_department;
  if (roll) bits.push(`Roll ${roll}`);
  if (batch) bits.push(batch);
  if (department) bits.push(department);
  return bits.length ? `${name} — ${bits.join(' · ')}` : name;
}

/** One label/value pair inside a pending card's submitted-profile grid. Returns null for a missing value, so no row ever reads "Roll: —" where the student simply didn't provide one. */
function createDetailRow(label, value) {
  if (!value) return null;
  return [
    createElement('p', { attrs: { style: FIELD_LABEL_STYLE }, text: label }),
    createElement('p', { attrs: { style: FIELD_VALUE_STYLE }, text: value }),
  ];
}

/** The submitted photo, or an initial-letter fallback — same two-state treatment components/common/Avatar.js gives every other avatar in this app, inlined here because this panel is styled inline throughout (see this file's header). */
function createSubmittedPhoto(request, name) {
  if (request.submitted_avatar_url) {
    return createElement('img', {
      classNames: ['claim-request-photo'],
      attrs: { src: request.submitted_avatar_url, alt: `Photo submitted by ${name}`, style: PHOTO_STYLE },
    });
  }
  return createElement('span', {
    classNames: ['claim-request-photo', 'claim-request-photo--fallback'],
    attrs: { 'aria-hidden': 'true', style: PHOTO_FALLBACK_STYLE },
    text: (name || '?').trim().charAt(0).toUpperCase() || '?',
  });
}

/**
 * @param {object} request - a claim_requests_with_context row, status = 'pending'
 * @param {{ onApprove?: (r: object) => void, onReject?: (r: object) => void }} handlers
 * @returns {HTMLElement}
 */
function createPendingRequestCard(request, { onApprove, onReject } = {}) {
  const card = createElement('div', { classNames: ['claim-request-card'], attrs: { style: CARD_STYLE } });

  const submittedName = request.display_full_name || request.student_full_name || 'Unnamed student';

  // ── Submitted profile: photo + name + a field-by-field grid ──
  const top = createElement('div', { attrs: { style: CARD_TOP_STYLE } });
  top.appendChild(createSubmittedPhoto(request, submittedName));

  const body = createElement('div', { attrs: { style: CARD_BODY_STYLE } });
  body.appendChild(createElement('p', {
    classNames: ['claim-request-name'],
    attrs: { style: NAME_STYLE },
    text: submittedName,
  }));

  const fields = createElement('div', { classNames: ['claim-request-fields'], attrs: { style: FIELDS_STYLE } });
  [
    createDetailRow('Roll', request.display_student_roll || request.student_roll),
    createDetailRow('Batch', request.display_batch_label || request.student_batch_label),
    createDetailRow('Department', request.display_department || request.student_department),
    // 023_student_request_nickname_bio.sql — same display_X-preferred-
    // over-submitted_X treatment as Department immediately above, so
    // an admin reviewing a "matches an existing student" request still
    // sees that student's own nickname/bio if this submission didn't
    // include one.
    createDetailRow('Nickname', request.display_nickname || request.submitted_nickname),
    createDetailRow('Bio', request.display_bio || request.submitted_bio),
    createDetailRow('Email', request.submitted_email),
    createDetailRow('Account', request.requester_display_name),
  ].forEach((row) => {
    if (!row) return;
    fields.appendChild(row[0]);
    fields.appendChild(row[1]);
  });
  if (fields.childNodes.length) body.appendChild(fields);

  // The one thing an admin must not miss before clicking Approve —
  // see this file's header, and 021's approve_claim_request(), which
  // links to this row instead of creating a second one.
  if (request.matches_existing_student) {
    body.appendChild(createElement('p', {
      classNames: ['claim-request-notice'],
      attrs: { style: NOTICE_STYLE },
      text: request.student_currently_claimed_by
        ? `⚠ This roll already belongs to "${request.student_full_name}", and that record is already claimed by another account. Approving will fail — verify identity and reject this request instead.`
        : `⚠ This roll already belongs to the existing record "${request.student_full_name}". Approving links this account to that record and leaves the record itself unchanged — the details above are not written to it. Edit the record in the Students tab if it needs correcting.`,
    }));
  }

  body.appendChild(createElement('p', {
    attrs: { style: `${CARD_SUBLINE_STYLE}margin-top:8px;` },
    text: `Submitted ${formatDateTime(request.created_at)}`,
  }));
  top.appendChild(body);
  card.appendChild(top);

  const actions = createElement('div', { attrs: { style: CARD_ACTIONS_STYLE } });

  const approveBtn = createElement('button', {
    classNames: ['claim-request-approve-btn', 'admin-btn', 'admin-btn--primary', 'admin-btn--sm'],
    attrs: { type: 'button', 'aria-label': `Approve the profile request from ${request.requester_display_name || 'this requester'} for ${submittedName}` },
    text: 'Approve',
  });
  approveBtn.addEventListener('click', () => onApprove?.(request));

  const rejectBtn = createElement('button', {
    classNames: ['claim-request-reject-btn', 'admin-btn', 'admin-btn--danger', 'admin-btn--sm'],
    attrs: { type: 'button', 'aria-label': `Reject the profile request from ${request.requester_display_name || 'this requester'} for ${submittedName}` },
    text: 'Reject',
  });
  rejectBtn.addEventListener('click', () => onReject?.(request));

  actions.appendChild(approveBtn);
  actions.appendChild(rejectBtn);
  card.appendChild(actions);

  return card;
}

/** @param {object} request - a claim_requests_with_context row, status = 'approved' | 'rejected' @returns {HTMLElement} */
function createHistoryRequestCard(request) {
  const card = createElement('div', { classNames: ['claim-request-card', 'claim-request-card--history'], attrs: { style: CARD_STYLE } });

  const body = createElement('div', { attrs: { style: CARD_BODY_STYLE } });
  const titleLine = createElement('p', { attrs: { style: CARD_LINE_STYLE } });
  titleLine.appendChild(document.createTextNode(`${request.requester_display_name || 'Someone'} \u2192 `));
  titleLine.appendChild(createElement('strong', {
    text: request.display_full_name || request.student_full_name || 'Unnamed student',
  }));
  body.appendChild(titleLine);
  body.appendChild(createElement('p', {
    attrs: { style: CARD_SUBLINE_STYLE },
    text: `Reviewed ${formatDateTime(request.reviewed_at)} by ${request.reviewer_display_name || 'an admin'}`,
  }));
  if (request.status === 'rejected' && request.rejection_reason) {
    body.appendChild(createElement('p', { attrs: { style: REASON_STYLE }, text: `"${request.rejection_reason}"` }));
  }
  card.appendChild(body);

  card.appendChild(createElement('span', {
    attrs: { style: request.status === 'approved' ? PILL_APPROVED_STYLE : PILL_REJECTED_STYLE },
    text: request.status === 'approved' ? 'Approved' : 'Rejected',
  }));

  return card;
}

/**
 * @param {{
 *   requests: object[], // claim_requests_with_context rows, every status, newest first
 *   onApprove?: (r: object) => void,          // fired immediately on click, before the confirmation dialog — mirrors StudentsPanel.js's onDelete
 *   onApproveConfirm?: (r: object) => Promise<void>, // fired if the confirmation dialog is confirmed
 *   onReject?: (r: object) => void,           // same shape as onApprove, for Reject
 *   onRejectConfirm?: (r: object, reason: string) => Promise<void>,
 * }} props
 * @returns {HTMLElement} <section class="claim-requests-panel">
 */
export function createClaimRequestsPanel({
  requests = [],
  onApprove,
  onApproveConfirm,
  onReject,
  onRejectConfirm,
} = {}) {
  const panel = createElement('section', {
    classNames: ['claim-requests-panel'],
    attrs: { 'aria-label': 'Student Profile Requests', style: PANEL_STYLE },
  });

  const header = createElement('div', { classNames: ['claim-requests-panel-header'], attrs: { style: HEADER_STYLE } });
  header.appendChild(createElement('h2', { attrs: { style: HEADER_TITLE_STYLE }, text: 'Student Profile Requests' }));
  panel.appendChild(header);

  if (!requests.length) {
    panel.appendChild(createEmptyState({
      icon: '📭',
      title: 'No profile requests yet',
      message: 'Submitted student profiles will show up here for review as soon as students send them in.',
    }));
    return panel;
  }

  const pending = requests.filter((r) => r.status === 'pending');
  const reviewed = requests.filter((r) => r.status !== 'pending').slice(0, HISTORY_LIMIT);

  function handleApproveClick(request) {
    const name = request.display_full_name || request.student_full_name || 'this student';
    onApprove?.(request);
    document.body.appendChild(createClaimConfirmationDialog({
      studentName: name,
      title: 'Approve this profile request?',
      message: request.matches_existing_student
        ? `Approve this request? ${request.requester_display_name || 'The requester'}'s account will be linked to the existing directory record for "${request.student_full_name || name}". That record's own details are left exactly as they are.`
        : `Approve this request? "${name}" will be added to the Student Directory as an official record, and ${request.requester_display_name || 'the requester'}'s account will be claimed immediately.`,
      confirmLabel: 'Approve',
      onConfirm: () => onApproveConfirm?.(request),
    }));
  }

  function handleRejectClick(request) {
    const name = request.display_full_name || request.student_full_name || 'this student';
    onReject?.(request);
    document.body.appendChild(createRejectClaimRequestDialog({
      requesterName: request.requester_display_name || 'this requester',
      studentName: name,
      title: 'Decline this profile request?',
      message: `Decline the profile submitted for "${name}"? No directory record is created and nothing is claimed. Add a reason so they know what to fix — they can correct it and resubmit.`,
      onConfirm: (reason) => onRejectConfirm?.(request, reason),
    }));
  }

  if (pending.length) {
    panel.appendChild(createElement('p', { attrs: { style: SECTION_LABEL_STYLE }, text: `Pending (${pending.length})` }));
    const pendingList = createElement('div', { classNames: ['claim-requests-list'], attrs: { style: LIST_STYLE } });
    pending.forEach((request) => pendingList.appendChild(
      createPendingRequestCard(request, { onApprove: handleApproveClick, onReject: handleRejectClick })
    ));
    panel.appendChild(pendingList);
  }

  if (reviewed.length) {
    panel.appendChild(createElement('p', { attrs: { style: SECTION_LABEL_STYLE }, text: 'Recently Reviewed' }));
    const historyList = createElement('div', { classNames: ['claim-requests-list', 'claim-requests-list--history'], attrs: { style: LIST_STYLE } });
    reviewed.forEach((request) => historyList.appendChild(createHistoryRequestCard(request)));
    panel.appendChild(historyList);
  }

  if (!pending.length && !reviewed.length) {
    // Only reachable if every request is pending but HISTORY_LIMIT
    // sliced reviewed down to empty from an already-empty array —
    // i.e. never, since reviewed starts from the same `requests` the
    // top-of-function length check already covered. Kept as a
    // defensive fallback rather than assumed away, the same
    // "impossible today, still guarded" caution
    // approve_claim_request() (020) applies to its own v_row.id
    // IS NULL check after two earlier guards already ruled it out.
    panel.appendChild(createEmptyState({ icon: '📭', title: 'No profile requests yet', message: '' }));
  }

  return panel;
}

export default createClaimRequestsPanel;

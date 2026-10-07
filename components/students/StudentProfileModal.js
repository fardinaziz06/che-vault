/**
 * components/students/StudentProfileModal.js
 * ─────────────────────────────────────────────────────────────────
 * FEATURE 3 (Larger Student Profile Popout). A larger, polished
 * modal/popout shown when a student card in the public Student
 * Directory (pages/students/StudentsPage.js) is clicked — "the
 * popup should feel like an expanded version of the existing profile
 * card," per the feature brief, so this renders exactly the same
 * fields components/students/StudentCard.js already does (full name,
 * nickname, batch/department/roll, claimed badge, Facebook link),
 * just larger and with the bio shown in full rather than truncated —
 * no field this project doesn't already treat as public is added
 * (see that file's own JSDoc for the complete, database-backed field
 * list; students.service.js's STUDENT_WRITABLE_FIELDS is the
 * authoritative source this mirrors).
 *
 * Same overlay/backdrop/Escape/focus-on-open shape as every other
 * modal in this project (components/dashboard/DeleteConfirmationDialog.js,
 * components/gallery/MemoryViewOverlay.js) — click the backdrop,
 * press Escape, or click the ✕ to close; nothing here is destructive,
 * so there's no confirmation step. A CSS-only open transition
 * (opacity + a slight scale-up on `.student-profile-modal`) is what
 * base.css's global `prefers-reduced-motion: reduce` rule already
 * collapses to an instant show for anyone who's asked for that — see
 * that file's header — so no JS branch is needed here for it.
 *
 * Content-agnostic like every other components/ file: no
 * services/*.service.js import, just the row StudentsPage.js already
 * fetched and the same isOwnClaim boolean it already computes for
 * StudentCard.js's own badge, so the two never disagree.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';

let modalSeq = 0; // unique id suffix per modal instance, so repeated opens never collide on aria-labelledby

/**
 * @param {{
 *   id: string,
 *   full_name: string,
 *   nickname?: string|null,
 *   department?: string|null,
 *   student_roll?: string|null,
 *   avatar_url?: string|null,
 *   bio?: string|null,
 *   facebook_url?: string|null,
 *   batch_label?: string|null,
 *   claimed_profile_id?: string|null,
 * }} student - the same row shape StudentCard.js reads
 * @param {{ isOwnClaim?: boolean, onClose?: () => void }} [options]
 * @returns {HTMLElement} A full-viewport `<div class="student-profile-modal-overlay">`.
 *   Append it to the DOM to show it; it removes itself on close (✕ /
 *   backdrop click / Escape), calling `onClose` each time so the
 *   caller can drop its own reference.
 */
export function createStudentProfileModal(student, options = {}) {
  const { isOwnClaim = false, onClose } = options;

  modalSeq += 1;
  const titleId = `student-profile-modal-title-${modalSeq}`;

  const overlay = createElement('div', { classNames: ['student-profile-modal-overlay'] });

  const modal = createElement('div', {
    classNames: ['student-profile-modal'],
    attrs: {
      role: 'dialog',
      'aria-modal': 'true',
      'aria-labelledby': titleId,
      tabindex: '-1',
    },
  });

  function close() {
    overlay.remove();
    onClose?.();
  }

  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close();
  });
  modal.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      close();
    }
  });

  const closeBtn = createElement('button', {
    classNames: ['student-profile-modal-close'],
    attrs: { type: 'button', 'aria-label': 'Close' },
    text: '×',
  });
  closeBtn.addEventListener('click', close);
  modal.appendChild(closeBtn);

  // ── Header: large avatar + name + nickname ──
  const header = createElement('div', { classNames: ['student-profile-modal-header'] });
  header.appendChild(createAvatar({
    src: student.avatar_url,
    name: student.full_name,
    classNames: ['student-profile-modal-avatar'],
  }));
  header.appendChild(createElement('h2', {
    classNames: ['student-profile-modal-name'],
    attrs: { id: titleId },
    text: student.full_name,
  }));
  if (student.nickname) {
    header.appendChild(createElement('p', {
      classNames: ['student-profile-modal-nickname'],
      text: `"${student.nickname}"`,
    }));
  }
  modal.appendChild(header);

  // ── Badges: claimed status + batch + department + roll — same set
  // and order as StudentCard.js's own, just laid out larger. ──
  const badges = createElement('div', { classNames: ['student-profile-modal-badges'] });
  if (student.claimed_profile_id) {
    badges.appendChild(createElement('span', {
      classNames: [
        'student-profile-modal-badge',
        isOwnClaim ? 'student-profile-modal-badge--claimed-you' : 'student-profile-modal-badge--claimed',
      ],
      text: isOwnClaim ? 'Claimed by you' : 'Claimed',
    }));
  }
  if (student.batch_label) {
    badges.appendChild(createElement('span', {
      classNames: ['student-profile-modal-badge', 'student-profile-modal-badge--batch'],
      text: student.batch_label,
    }));
  }
  if (student.department) {
    badges.appendChild(createElement('span', { classNames: ['student-profile-modal-badge'], text: student.department }));
  }
  if (student.student_roll) {
    badges.appendChild(createElement('span', { classNames: ['student-profile-modal-badge'], text: `Roll ${student.student_roll}` }));
  }
  if (badges.childNodes.length) modal.appendChild(badges);

  // ── Bio — the one field shown in FULL here where the card truncates
  // it (BIO_PREVIEW_LENGTH in StudentCard.js) — the clearest "larger,
  // expanded version" win this feature asks for. ──
  if (student.bio) {
    modal.appendChild(createElement('p', { classNames: ['student-profile-modal-bio'], text: student.bio }));
  }

  // ── Facebook link — same single social platform StudentCard.js links, styled as a full-width button here. ──
  if (student.facebook_url) {
    modal.appendChild(createElement('a', {
      classNames: ['student-profile-modal-facebook'],
      attrs: {
        href: student.facebook_url,
        target: '_blank',
        rel: 'noopener noreferrer',
        'aria-label': `${student.full_name} on Facebook`,
      },
      text: 'View on Facebook ↗',
    }));
  }

  overlay.appendChild(modal);

  // Focus the dialog itself (not a form field — there's nothing to
  // type here) once mounted, so Escape/Tab work immediately.
  setTimeout(() => modal.focus(), 0);

  return overlay;
}

export default createStudentProfileModal;

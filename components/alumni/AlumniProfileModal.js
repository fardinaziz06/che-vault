/**
 * components/alumni/AlumniProfileModal.js
 * ─────────────────────────────────────────────────────────────────
 * The larger "profile popout" for one alumnus — opened from
 * AlumniCard.js by any visitor, signed in or not. Same concept and the
 * same overlay/backdrop/Escape/close-button behaviour as
 * components/teachers/TeacherProfileModal.js and components/students/
 * StudentProfileModal.js, so the three directories feel like one
 * system; it just has more to show (position, organization, location,
 * higher studies, biography), each rendered only when present.
 *
 * Every value is inserted as text (createElement `text`), never as
 * HTML. `profile_url` is used as an `href` only because the alumni
 * service guarantees it is a plain http(s) URL (see AlumniCard.js).
 *
 * Content-agnostic like every other components/ file: no
 * services/*.service.js import.
 */

import { createElement } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';

let modalSeq = 0; // unique id suffix per modal instance, so repeated opens never collide on aria-labelledby

/**
 * @param {object} alumni - one row from services/alumni.service.js#getAlumni()
 * @param {{ onClose?: () => void }} [options]
 * @returns {HTMLElement} A full-viewport `<div class="alumni-profile-modal-overlay">`.
 *   Append it to the DOM to show it; it removes itself on close (✕ /
 *   backdrop click / Escape), calling `onClose` each time.
 */
export function createAlumniProfileModal(alumni, options = {}) {
  const { onClose } = options;

  modalSeq += 1;
  const titleId = `alumni-profile-modal-title-${modalSeq}`;

  const overlay = createElement('div', { classNames: ['alumni-profile-modal-overlay'] });
  const modal = createElement('div', {
    classNames: ['alumni-profile-modal'],
    attrs: { role: 'dialog', 'aria-modal': 'true', 'aria-labelledby': titleId, tabindex: '-1' },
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
    classNames: ['alumni-profile-modal-close'],
    attrs: { type: 'button', 'aria-label': 'Close' },
    text: '×',
  });
  closeBtn.addEventListener('click', close);
  modal.appendChild(closeBtn);

  // ── Large photo + name + badges ──
  modal.appendChild(createAvatar({
    src: alumni.photo_url,
    name: alumni.full_name,
    classNames: ['alumni-profile-modal-avatar'],
  }));
  modal.appendChild(createElement('h2', {
    classNames: ['alumni-profile-modal-name'],
    attrs: { id: titleId },
    text: alumni.full_name,
  }));

  const badges = createElement('div', { classNames: ['alumni-profile-modal-badges'] });
  badges.appendChild(createElement('span', {
    classNames: ['alumni-profile-modal-badge'],
    text: `Batch ${alumni.graduation_year}`,
  }));
  if (alumni.specialization) {
    badges.appendChild(createElement('span', {
      classNames: ['alumni-profile-modal-badge', 'alumni-profile-modal-badge--field'],
      text: alumni.specialization,
    }));
  }
  modal.appendChild(badges);

  // ── Current role, one line: "Position · Organization" ──
  const role = [alumni.current_position, alumni.organization].filter(Boolean).join(' · ');
  if (role) {
    modal.appendChild(createElement('p', { classNames: ['alumni-profile-modal-role'], text: role }));
  }

  // ── Labelled details — only the ones that exist ──
  const rows = [
    ['Location', alumni.location],
    ['Higher studies', alumni.higher_studies],
  ].filter(([, value]) => Boolean(value));

  if (rows.length) {
    const list = createElement('dl', { classNames: ['alumni-profile-modal-details'] });
    rows.forEach(([label, value]) => {
      const row = createElement('div', { classNames: ['alumni-profile-modal-detail'] });
      row.appendChild(createElement('dt', { text: label }));
      row.appendChild(createElement('dd', { text: value }));
      list.appendChild(row);
    });
    modal.appendChild(list);
  }

  if (alumni.bio) {
    modal.appendChild(createElement('p', { classNames: ['alumni-profile-modal-bio'], text: alumni.bio }));
  }

  if (alumni.profile_url) {
    modal.appendChild(createElement('a', {
      classNames: ['alumni-profile-modal-link'],
      attrs: { href: alumni.profile_url, target: '_blank', rel: 'noopener noreferrer' },
      text: 'View profile ↗',
    }));
  }

  overlay.appendChild(modal);

  setTimeout(() => modal.focus(), 0);

  return overlay;
}

export default createAlumniProfileModal;

/**
 * components/teachers/TeacherProfileModal.js
 * ─────────────────────────────────────────────────────────────────
 * FEATURE 4 (Larger Teacher Profile Popout). Same concept as
 * components/students/StudentProfileModal.js (FEATURE 3), applied to
 * the Teacher Directory (pages/teachers/TeachersPage.js) — "Use the
 * same design language as the student profile popup so the two feel
 * like part of one system," per the feature brief, so this file
 * mirrors that one's structure/class-naming/overlay-backdrop-Escape
 * behavior deliberately closely rather than inventing a second visual
 * language. Only Name, Email, Photo, and Title are shown — exactly
 * TeacherCard.js's own fields (migration 017 / teachers.service.js) —
 * no research interests, office, or phone number, per the feature
 * brief's own explicit exclusion list.
 *
 * Content-agnostic like every other components/ file: no
 * services/*.service.js import.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';

let modalSeq = 0; // unique id suffix per modal instance, so repeated opens never collide on aria-labelledby

/**
 * @param {{ name: string, email: string, title: string, photo_url?: string|null }} teacher
 * @param {{ onClose?: () => void }} [options]
 * @returns {HTMLElement} A full-viewport `<div class="teacher-profile-modal-overlay">`.
 *   Append it to the DOM to show it; it removes itself on close (✕ /
 *   backdrop click / Escape), calling `onClose` each time so the
 *   caller can drop its own reference.
 */
export function createTeacherProfileModal(teacher, options = {}) {
  const { onClose } = options;

  modalSeq += 1;
  const titleId = `teacher-profile-modal-title-${modalSeq}`;

  const overlay = createElement('div', { classNames: ['teacher-profile-modal-overlay'] });

  const modal = createElement('div', {
    classNames: ['teacher-profile-modal'],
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
    classNames: ['teacher-profile-modal-close'],
    attrs: { type: 'button', 'aria-label': 'Close' },
    text: '×',
  });
  closeBtn.addEventListener('click', close);
  modal.appendChild(closeBtn);

  // ── Large photo + name + title (badge-styled, like the rank it is) ──
  modal.appendChild(createAvatar({
    src: teacher.photo_url,
    name: teacher.name,
    classNames: ['teacher-profile-modal-avatar'],
  }));
  modal.appendChild(createElement('h2', {
    classNames: ['teacher-profile-modal-name'],
    attrs: { id: titleId },
    text: teacher.name,
  }));
  if (teacher.title) {
    modal.appendChild(createElement('span', {
      classNames: ['teacher-profile-modal-title-badge'],
      text: teacher.title,
    }));
  }

  if (teacher.email) {
    modal.appendChild(createElement('a', {
      classNames: ['teacher-profile-modal-email'],
      attrs: { href: `mailto:${teacher.email}` },
      text: teacher.email,
    }));
  }

  overlay.appendChild(modal);

  setTimeout(() => modal.focus(), 0);

  return overlay;
}

export default createTeacherProfileModal;

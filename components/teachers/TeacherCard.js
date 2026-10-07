/**
 * components/teachers/TeacherCard.js
 * ─────────────────────────────────────────────────────────────────
 * One teacher card for /pages/teachers (pages/teachers/TeachersPage.js
 * — its only caller). UI Polish phase, spec §12.
 *
 * Deliberately minimal, matching migration 017 / teachers.service.js:
 * Photo, Name, Title, Email — nothing else. No research interests, no
 * office location, no bio; the spec is explicit that this directory
 * stays this small.
 *
 * Structurally mirrors components/students/StudentCard.js (avatar +
 * name + a labeled line beneath) but is its own file rather than a
 * shared one — same "content-agnostic, page owns data" split
 * components/README.md already documents, and Teachers' fields don't
 * overlap with Students' (batch/claim state) closely enough to make
 * one generic card worth the added indirection.
 *
 * FEATURE 4 (Larger Teacher Profile Popout) added the optional
 * `onOpenProfile` callback below — the same opt-in "only interactive
 * when a caller wires it up" shape StudentCard.js's own
 * onOpenProfile just gained for FEATURE 3 (see that file's header for
 * the full reasoning; this mirrors it exactly, including stopping the
 * inner mailto: link's click from also popping the modal open).
 *
 * Usage:
 *   import { createTeacherCard } from '../teachers/TeacherCard.js';
 *   grid.appendChild(createTeacherCard(teacher, { onOpenProfile }));
 */

import { createElement } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';

/**
 * @param {{ name: string, email: string, title: string, photo_url?: string|null }} teacher
 * @param {{ onOpenProfile?: (teacher: object) => void }} [options] - FEATURE 4
 * @returns {HTMLElement}
 */
export function createTeacherCard(teacher, options = {}) {
  const { onOpenProfile } = options;

  const card = createElement('div', {
    classNames: ['teacher-card'],
    attrs: onOpenProfile ? { role: 'button', tabindex: '0', 'aria-label': `View ${teacher.name}'s profile` } : {},
  });

  if (onOpenProfile) {
    card.addEventListener('click', () => onOpenProfile(teacher));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpenProfile(teacher);
      }
    });
  }

  card.appendChild(createAvatar({
    src: teacher.photo_url,
    name: teacher.name,
    classNames: ['teacher-card-avatar'],
  }));

  const body = createElement('div', { classNames: ['teacher-card-body'] });
  body.appendChild(createElement('div', { classNames: ['teacher-card-name'], text: teacher.name }));
  body.appendChild(createElement('div', { classNames: ['teacher-card-title'], text: teacher.title }));
  const emailLink = createElement('a', {
    classNames: ['teacher-card-email'],
    attrs: { href: `mailto:${teacher.email}` },
    text: teacher.email,
  });
  if (onOpenProfile) emailLink.addEventListener('click', (event) => event.stopPropagation());
  body.appendChild(emailLink);
  card.appendChild(body);

  return card;
}

export default createTeacherCard;

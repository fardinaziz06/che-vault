/**
 * components/alumni/AlumniCard.js
 * ─────────────────────────────────────────────────────────────────
 * One alumni card for /pages/alumni (pages/alumni/AlumniPage.js — its
 * only caller). Alumni + navigation update.
 *
 * Structurally the sibling of components/students/StudentCard.js
 * (avatar + name + badge + a few labelled lines + an optional external
 * link) and components/teachers/TeacherCard.js (whole card opens a
 * larger profile when a caller supplies `onOpenProfile`), but its own
 * file: alumni fields (position, organization, specialization,
 * location) don't overlap with either closely enough to justify one
 * generic card — the same "content-agnostic, page owns data" split
 * components/README.md documents.
 *
 * Shows only what is present: every field except the name and batch
 * is optional, and an absent one leaves no empty row behind. The
 * longer fields (higher studies, biography) are deliberately kept for
 * the profile modal — the card stays a scannable summary.
 *
 * `profile_url` is used as-is: services/alumni.service.js#getAlumni()
 * only ever returns a plain http(s) URL there (anything else is nulled),
 * so it is safe as an `href`. This component imports no service.
 *
 * Usage:
 *   grid.appendChild(createAlumniCard(alumni, { onOpenProfile }));
 */

import { createElement } from '../../utils/dom.js';
import { createAvatar } from '../common/Avatar.js';

/**
 * @param {{
 *   full_name: string, graduation_year: number, current_position?: string|null,
 *   organization?: string|null, specialization?: string|null, location?: string|null,
 *   profile_url?: string|null, photo_url?: string|null,
 * }} alumni
 * @param {{ onOpenProfile?: (alumni: object) => void }} [options]
 * @returns {HTMLElement}
 */
export function createAlumniCard(alumni, options = {}) {
  const { onOpenProfile } = options;

  const card = createElement('div', {
    classNames: ['alumni-card'],
    attrs: onOpenProfile ? { role: 'button', tabindex: '0', 'aria-label': `View ${alumni.full_name}'s profile` } : {},
  });

  if (onOpenProfile) {
    card.addEventListener('click', () => onOpenProfile(alumni));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpenProfile(alumni);
      }
    });
  }

  // ── Header: avatar + name + batch ──
  const header = createElement('div', { classNames: ['alumni-card-header'] });
  header.appendChild(createAvatar({
    src: alumni.photo_url,
    name: alumni.full_name,
    classNames: ['alumni-card-avatar'],
  }));
  const heading = createElement('div', { classNames: ['alumni-card-heading'] });
  heading.appendChild(createElement('div', { classNames: ['alumni-card-name'], text: alumni.full_name }));
  heading.appendChild(createElement('span', {
    classNames: ['alumni-card-batch'],
    text: `Batch ${alumni.graduation_year}`,
  }));
  header.appendChild(heading);
  card.appendChild(header);

  // ── Role: position over organization ──
  if (alumni.current_position || alumni.organization) {
    const role = createElement('div', { classNames: ['alumni-card-role'] });
    if (alumni.current_position) {
      role.appendChild(createElement('div', { classNames: ['alumni-card-position'], text: alumni.current_position }));
    }
    if (alumni.organization) {
      role.appendChild(createElement('div', { classNames: ['alumni-card-organization'], text: alumni.organization }));
    }
    card.appendChild(role);
  }

  if (alumni.location) {
    card.appendChild(createElement('div', { classNames: ['alumni-card-location'], text: alumni.location }));
  }

  // ── Footer: field of work + external profile link ──
  if (alumni.specialization || alumni.profile_url) {
    const footer = createElement('div', { classNames: ['alumni-card-footer'] });
    if (alumni.specialization) {
      footer.appendChild(createElement('span', { classNames: ['alumni-card-tag'], text: alumni.specialization }));
    }
    if (alumni.profile_url) {
      const link = createElement('a', {
        classNames: ['alumni-card-link'],
        attrs: {
          href: alumni.profile_url,
          target: '_blank',
          rel: 'noopener noreferrer',
          'aria-label': `${alumni.full_name}'s professional profile`,
        },
        text: 'Profile ↗',
      });
      // The card itself may open the profile modal — without this, following the link would also pop it open.
      link.addEventListener('click', (event) => event.stopPropagation());
      footer.appendChild(link);
    }
    card.appendChild(footer);
  }

  return card;
}

export default createAlumniCard;

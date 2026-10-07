/**
 * components/students/StudentCard.js
 * ─────────────────────────────────────────────────────────────────
 * A single student card for the public Student Directory (Sprint 2
 * Phase 2, `/students`): avatar, full name, nickname, department,
 * student roll, batch, a truncated bio, and a Facebook link — no
 * other social platform (see this sprint's own "Facebook only" scope
 * note; GitHub/LinkedIn/Instagram/Twitter are explicitly excluded,
 * not an oversight).
 *
 * Same shape as components/vault/ResourceCard.js on purpose (header
 * → optional description → badges → optional footer, plus a
 * same-DOM-shape skeleton twin) so the two card types read as the
 * same "card language" even though the data is unrelated. Every
 * field below except full_name and batch_label is nullable at the
 * database layer (013_batch_and_student_directory.sql) and rendered
 * conditionally — the same discipline ResourceCard.js already
 * applies to its own nullable fields (subject_name, description,
 * file_size, …), never a blank "null"/"undefined" placeholder.
 *
 * Reads students.service.js#getStudents()'s already-flattened row
 * shape (batch_label / batch_intake_year merged on by the service —
 * see that file's header) — this component stays content-agnostic
 * and never imports a services/*.service.js module, same rule every
 * other components/ file follows.
 *
 * Unlike ResourceCard, every student card uses one fixed accent
 * (--teal, the same brand accent VaultPage.js's eyebrow/home-link and
 * AccountPage.js's avatar initial already use) rather than a
 * per-category accent map — there's no natural per-student grouping
 * to color-code the way resource categories are.
 *
 * Sprint 2 Phase 4 (Student Profile Claiming) added the optional
 * second `options` parameter below, plus reading
 * student.claimed_profile_id (013's column; always present on rows
 * from getStudents(), never selected-for specially) to show a
 * "Claimed" badge and, when the caller said this viewer may, a Claim
 * action.
 *
 * Pre-launch fix #3b (Student-Submitted Profile Onboarding) removed
 * that Claim action entirely, along with `canClaim`/`isPendingClaim`/
 * `onClaim`/`onClaimConfirm` and this file's import of
 * ClaimConfirmationDialog.js. Onboarding no longer works by picking a
 * row out of this directory — a student submits their own profile and
 * an admin approves it (see
 * components/students/ProfileRequestStatus.js and
 * database/migrations/021_student_profile_requests.sql) — so a
 * per-row "this one is me" button has nothing left to mean, and
 * leaving one would be the second, competing workflow this phase
 * explicitly rules out (§13).
 *
 * What survives is purely informational: `isOwnClaim` still swaps the
 * "Claimed" badge for "Claimed by you" on the viewer's own row. Called
 * with no `options` at all — the anonymous-visitor case — this
 * function renders exactly as it always has.
 *
 * FEATURE 3 (Larger Student Profile Popout) made the whole card open
 * StudentProfileModal.js on click — `onOpenProfile`, the third
 * `options` key. The card stays a plain, non-interactive `<article>`
 * when it's omitted (so a caller that doesn't wire up a modal gets
 * back exactly the read-only card this always was); when it's
 * present, the card becomes a real, keyboard-operable control (`role
 *="button"`, `tabindex="0"`, click + Enter/Space — the same pattern
 * UploadResourceDialog.js's own dropzone already uses for a
 * non-`<button>` element that still needs to act like one) without
 * changing its element type, so every existing `.student-card` CSS
 * rule keeps applying unmodified. The inner Facebook link stops that
 * click from bubbling up to the card (see its own listener below) so
 * clicking "Facebook" opens Facebook, not the profile modal.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';
import { truncate } from '../../utils/formatters.js';
import { createAvatar } from '../common/Avatar.js';

const BIO_PREVIEW_LENGTH = 140;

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
 * }} student - a row from students.service.js#getStudents()
 * @param {{
 *   isOwnClaim?: boolean, // this row is the current viewer's own claimed profile — Sprint 2 Phase 4
 *   onOpenProfile?: (student: object) => void, // FEATURE 3 — makes the whole card open the larger profile modal
 * }} [options] - optional; omitting it renders the anonymous-visitor
 *   view. StudentsPage.js is the only current caller — see that file
 *   for how isOwnClaim is computed.
 * @returns {HTMLElement} <article class="student-card">
 */
export function createStudentCard(student, options = {}) {
  const { isOwnClaim = false, onOpenProfile } = options;

  const card = createElement('article', {
    classNames: ['student-card'],
    // FEATURE 3: only made interactive when a caller actually wants a
    // modal — see this file's header.
    attrs: onOpenProfile ? { role: 'button', tabindex: '0', 'aria-label': `View ${student.full_name}'s profile` } : {},
  });

  if (onOpenProfile) {
    card.addEventListener('click', () => onOpenProfile(student));
    card.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        onOpenProfile(student);
      }
    });
  }

  // ── Header: avatar + name + nickname ──
  const header = createElement('div', { classNames: ['student-card-header'] });
  header.appendChild(createAvatar({
    src: student.avatar_url,
    name: student.full_name,
    classNames: ['student-card-avatar'],
  }));

  const heading = createElement('div', { classNames: ['student-card-heading'] });
  heading.appendChild(createElement('h3', {
    classNames: ['student-card-name'],
    text: student.full_name,
  }));
  if (student.nickname) {
    heading.appendChild(createElement('p', {
      classNames: ['student-card-nickname'],
      text: `"${student.nickname}"`,
    }));
  }
  header.appendChild(heading);
  card.appendChild(header);

  // ── Bio preview (truncated) ──
  if (student.bio) {
    card.appendChild(createElement('p', {
      classNames: ['student-card-bio'],
      text: truncate(student.bio, BIO_PREVIEW_LENGTH),
    }));
  }

  // ── Badges: claimed status (if any, Sprint 2 Phase 4) + batch
  // (accent-tinted) + department + roll (neutral) ──
  const badges = createElement('div', { classNames: ['student-card-badges'] });
  if (student.claimed_profile_id) {
    badges.appendChild(createElement('span', {
      classNames: [
        'student-card-badge',
        isOwnClaim ? 'student-card-badge--claimed-you' : 'student-card-badge--claimed',
      ],
      text: isOwnClaim ? 'Claimed by you' : 'Claimed',
    }));
  }
  if (student.batch_label) {
    badges.appendChild(createElement('span', {
      classNames: ['student-card-badge', 'student-card-badge--batch'],
      text: student.batch_label,
    }));
  }
  if (student.department) {
    badges.appendChild(createElement('span', {
      classNames: ['student-card-badge'],
      text: student.department,
    }));
  }
  if (student.student_roll) {
    badges.appendChild(createElement('span', {
      classNames: ['student-card-badge'],
      text: `Roll ${student.student_roll}`,
    }));
  }
  if (badges.childNodes.length) card.appendChild(badges);

  // ── Footer: Facebook link (the only social platform this directory
  // shows). The Claim action that shared this row through pre-launch
  // fix #3 is gone (see this file's header), so the footer is back to
  // exactly the one thing it held before Phase 4. .student-card-footer-row
  // is kept as the wrapper anyway — it is what styles/pages/students.css
  // lays the footer out with today, and removing it would be a visual
  // change this phase has no reason to make.
  if (student.facebook_url) {
    const footer = createElement('div', { classNames: ['student-card-footer'] });
    const footerRow = createElement('div', { classNames: ['student-card-footer-row'] });

    footerRow.appendChild(createElement('a', {
      classNames: ['student-card-facebook'],
      attrs: {
        href: student.facebook_url,
        target: '_blank',
        rel: 'noopener noreferrer',
        'aria-label': `${student.full_name} on Facebook`,
      },
      text: 'Facebook',
    }));
    // FEATURE 3: the card itself may now have its own click handler
    // (onOpenProfile, above) — without this, clicking "Facebook" would
    // both open Facebook and pop the profile modal open behind it.
    footerRow.lastChild.addEventListener('click', (event) => event.stopPropagation());

    footer.appendChild(footerRow);
    card.appendChild(footer);
  }

  return card;
}

/**
 * Same DOM shape as createStudentCard(), filled with inert grey
 * blocks instead of real content — shown while StudentsPage.js's data
 * is loading. Decorative only (aria-hidden): screen readers rely on
 * the page's own status text instead — see
 * pages/students/StudentsPage.js, same convention as
 * ResourceCard.js#createResourceCardSkeleton().
 *
 * @returns {HTMLElement}
 */
export function createStudentCardSkeleton() {
  const card = createElement('article', {
    classNames: ['student-card', 'student-card--skeleton'],
    attrs: { 'aria-hidden': 'true' },
  });

  const header = createElement('div', { classNames: ['student-card-header'] });
  header.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-avatar'] }));

  const heading = createElement('div', { classNames: ['student-card-heading'] });
  heading.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-line', 'student-skeleton-line--name'] }));
  heading.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-line', 'student-skeleton-line--nickname'] }));
  header.appendChild(heading);
  card.appendChild(header);

  card.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-line', 'student-skeleton-line--bio'] }));
  card.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-line', 'student-skeleton-line--bio-short'] }));

  const badges = createElement('div', { classNames: ['student-card-badges'] });
  badges.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-pill'] }));
  badges.appendChild(createElement('span', { classNames: ['student-skeleton-block', 'student-skeleton-pill'] }));
  card.appendChild(badges);

  return card;
}

export default createStudentCard;

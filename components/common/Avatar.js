/**
 * components/common/Avatar.js
 * ─────────────────────────────────────────────────────────────────
 * Generic image-or-initial avatar. Renders a real image when `src`
 * is given, falling back to an uppercase initial (from `name`) when
 * there's no src, or the image URL turns out to be broken/unreachable
 * — the exact same fallback pattern pages/account/AccountPage.js
 * already hand-rolls for a profile's own avatar (see that file's
 * "Avatar" comment) and components/dashboard/Topbar.js hand-rolls
 * again for the Admin Console's topbar avatar. Sprint 2 Phase 2's
 * StudentCard is a third independent call site for the same handful
 * of lines, so — per this project's own "extract it, reuse it, avoid
 * duplication" rule — it's pulled out here instead of becoming a
 * fourth copy.
 *
 * Deliberately NOT wired into AccountPage.js / Topbar.js's existing
 * `.account-avatar` / topbar-avatar markup: those already work, and
 * refactoring them is outside this phase's footprint. New callers
 * (StudentCard.js today) should use this instead of hand-rolling
 * their own copy.
 *
 * Visual treatment (circle, --bg3 fill, --border2 ring, --teal
 * initial) matches .account-avatar in styles/pages/account.css —
 * see this component's own base rules in styles/pages/students.css
 * (kept local there for the same "stay scoped to what this phase
 * touches" reason styles/pages/vault.css's .sr-only rule already
 * documents; move to a shared stylesheet if/when a second page
 * outside Students adopts this component).
 *
 * Usage:
 *   import { createAvatar } from '../common/Avatar.js';
 *   container.appendChild(createAvatar({ src: student.avatar_url, name: student.full_name }));
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{
 *   src?: string|null,     // image URL; falsy -> initial fallback immediately
 *   name?: string,         // used to derive the fallback initial (first letter, uppercased)
 *   classNames?: string[], // extra classes on the root element, e.g. size modifiers
 * }} [options]
 * @returns {HTMLElement}
 */
export function createAvatar({ src, name = '', classNames = [] } = {}) {
  const initial = name.trim().charAt(0).toUpperCase() || '?';

  const avatar = createElement('div', {
    classNames: ['avatar', ...classNames],
    attrs: { 'aria-hidden': 'true' }, // decorative — the name text next to it already carries the meaning
  });

  if (src) {
    const img = createElement('img', { attrs: { src, alt: '' } });
    // Falls back to the initial if the URL is broken/unreachable, rather
    // than leaving a broken-image icon on an otherwise clean card — same
    // reasoning as AccountPage.js's identical listener.
    img.addEventListener('error', () => {
      img.remove();
      avatar.textContent = initial;
    }, { once: true });
    avatar.appendChild(img);
  } else {
    avatar.textContent = initial;
  }

  return avatar;
}

export default createAvatar;

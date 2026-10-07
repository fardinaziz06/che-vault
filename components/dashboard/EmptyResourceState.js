/**
 * components/dashboard/EmptyResourceState.js
 * ─────────────────────────────────────────────────────────────────
 * Placeholder resource card shown when a category has no resources —
 * Phase 4.1 (Resource Manager Foundation). Every category is empty
 * right now (uploads are out of scope for this phase), so this is
 * what ResourceCategoryPage.js renders for all 7 categories.
 *
 * Deliberately its own component rather than a reuse of
 * PlaceholderPanel.js: PlaceholderPanel always renders a "Coming
 * Soon" badge, which would be inaccurate here — the Resource Manager
 * itself is built and navigable, it's the *data* that's empty, not
 * the feature. This borrows the same visual family instead (surface
 * card, centered icon + heading, styles/pages/admin.css) so it still
 * reads as part of the same design language.
 *
 * Follows the same convention as StatCard.js / PlaceholderPanel.js:
 * a factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{ message?: string, hint?: string, icon?: string }} [props]
 * @returns {HTMLElement} <div class="resources-empty-state">
 */
export function createEmptyResourceState({
  message = 'No resources available.',
  hint = 'Resources added to this category will show up here.',
  icon = '🗂️',
} = {}) {
  const card = createElement('div', {
    classNames: ['resources-empty-state'],
    attrs: { role: 'status' },
  });

  card.appendChild(createElement('div', {
    classNames: ['resources-empty-state-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon,
  }));

  card.appendChild(createElement('p', {
    classNames: ['resources-empty-state-message'],
    text: message,
  }));

  if (hint) {
    card.appendChild(createElement('p', {
      classNames: ['resources-empty-state-hint'],
      text: hint,
    }));
  }

  return card;
}

export default createEmptyResourceState;

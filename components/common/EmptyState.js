/**
 * components/common/EmptyState.js
 * ─────────────────────────────────────────────────────────────────
 * Generic, content-agnostic empty state — icon + message + an
 * optional hint and an optional action button. This is the
 * "EmptyState" atom components/README.md already planned for
 * components/common/ ("Generic atoms: Button, Modal, Loader,
 * EmptyState, Pagination"); Phase 4.3 (Student Resource Library
 * Experience) is its first caller — see pages/vault/VaultPage.js,
 * which uses it for the "no resources match the current
 * search/filters" state.
 *
 * Deliberately separate from
 * components/dashboard/EmptyResourceState.js (the Admin Resource
 * Manager's own "this category has nothing in it yet" card): that
 * one is admin-specific, styled for the Admin Console, and this
 * phase must not touch admin functionality. This component knows
 * nothing about resources, categories, or any other domain — any
 * future page can reuse it for its own empty state.
 *
 * Styled in styles/pages/vault.css for now, since Vault is its only
 * caller today. components/README.md's own guidance is to move
 * shared component styles into styles/components.css once a second
 * page adopts a components/common/ piece like this one.
 *
 * Follows the same convention as every other components/ file: a
 * factory function returning a plain HTMLElement, content-agnostic,
 * no services/*.service.js imports.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{
 *   icon?: string,
 *   title: string,
 *   message?: string,
 *   actionLabel?: string,
 *   onAction?: () => void,
 * }} props
 * @returns {HTMLElement} <div class="empty-state">
 */
export function createEmptyState({ icon = '🗂️', title, message = '', actionLabel = '', onAction } = {}) {
  const card = createElement('div', {
    classNames: ['empty-state'],
    attrs: { role: 'status' },
  });

  card.appendChild(createElement('div', {
    classNames: ['empty-state-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon,
  }));

  card.appendChild(createElement('p', {
    classNames: ['empty-state-title'],
    text: title,
  }));

  if (message) {
    card.appendChild(createElement('p', {
      classNames: ['empty-state-message'],
      text: message,
    }));
  }

  if (actionLabel) {
    const button = createElement('button', {
      classNames: ['empty-state-action'],
      attrs: { type: 'button' },
      text: actionLabel,
    });
    button.addEventListener('click', () => onAction?.());
    card.appendChild(button);
  }

  return card;
}

export default createEmptyState;

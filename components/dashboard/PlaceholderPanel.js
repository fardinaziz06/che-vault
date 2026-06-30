/**
 * components/dashboard/PlaceholderPanel.js
 * ─────────────────────────────────────────────────────────────────
 * Shared "Page Title" + "Coming Soon" panel used by every admin
 * sub-page that has no functionality yet in Phase 3.5.1 (Academic
 * Structure, Resource Manager, Archive Manager, User Management,
 * Settings). No CRUD, no data fetching — see pages/admin/
 * AdminPlaceholderPage.js, the controller that renders this.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{ title: string, icon?: string, description?: string }} props
 * @returns {HTMLElement} <div class="placeholder-panel">
 */
export function createPlaceholderPanel({ title, icon = '🚧', description } = {}) {
  const panel = createElement('div', { classNames: ['placeholder-panel'] });

  const iconEl = createElement('div', {
    classNames: ['placeholder-panel-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon,
  });
  const heading = createElement('h1', { text: title });
  const badge = createElement('div', { classNames: ['placeholder-panel-badge'], text: 'Coming Soon' });

  panel.appendChild(iconEl);
  panel.appendChild(heading);
  panel.appendChild(badge);

  if (description) {
    panel.appendChild(createElement('p', { text: description }));
  }

  return panel;
}

export default createPlaceholderPanel;

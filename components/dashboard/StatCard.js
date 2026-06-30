/**
 * components/dashboard/StatCard.js
 * ─────────────────────────────────────────────────────────────────
 * A single placeholder statistic card for the Admin Dashboard home
 * page (Phase 3.5.1 — Vault Console Layout). Pure presentation: takes
 * a label/value/icon and renders a card. No service imports, no
 * database queries — this phase only builds the layout. Values are
 * passed in by the page controller as static placeholders (e.g. "0"),
 * see pages/admin-dashboard/AdminDashboardPage.js.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{ label: string, value: string|number, icon?: string }} props
 * @returns {HTMLElement} <div class="stat-card">
 */
export function createStatCard({ label, value, icon = '📊' }) {
  const card = createElement('div', { classNames: ['stat-card'] });

  const top = createElement('div', { classNames: ['stat-card-top'] });
  const iconEl = createElement('span', {
    classNames: ['stat-card-icon'],
    attrs: { 'aria-hidden': 'true' },
    text: icon,
  });
  top.appendChild(iconEl);

  const valueEl = createElement('div', { classNames: ['stat-card-value'], text: String(value) });
  const labelEl = createElement('div', { classNames: ['stat-card-label'], text: label });
  const noteEl = createElement('div', { classNames: ['stat-card-note'], text: 'Coming soon' });

  card.appendChild(top);
  card.appendChild(valueEl);
  card.appendChild(labelEl);
  card.appendChild(noteEl);

  return card;
}

/**
 * Renders a grid of stat cards.
 *
 * @param {Array<{ label: string, value: string|number, icon?: string }>} stats
 * @returns {HTMLElement} <div class="stat-grid">
 */
export function createStatGrid(stats = []) {
  const grid = createElement('div', { classNames: ['stat-grid'] });
  stats.forEach((stat) => grid.appendChild(createStatCard(stat)));
  return grid;
}

export default createStatGrid;

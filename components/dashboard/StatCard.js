/**
 * components/dashboard/StatCard.js
 * ─────────────────────────────────────────────────────────────────
 * A single statistic card for the Admin Dashboard home page. Pure
 * presentation: takes a label/value/icon/note and renders a card. No
 * service imports, no database queries — the page controller
 * resolves the values (pages/admin-dashboard/AdminDashboardPage.js).
 *
 * Milestone 3.3 (§8 — stats preparation): `note` is now a prop
 * (default `'Coming soon'`, unchanged from before) rather than a
 * hardcoded string — AdminDashboardPage.js now passes real numbers
 * from a live services/stats.service.js#getVaultStats() call, and
 * "Coming soon" under a real, live count would be actively
 * misleading. Any other caller that doesn't pass `note` keeps today's
 * exact text and behaviour.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * @param {{ label: string, value: string|number, icon?: string, note?: string }} props
 * @returns {HTMLElement} <div class="stat-card">
 */
export function createStatCard({ label, value, icon = '📊', note = 'Coming soon' }) {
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
  const noteEl = createElement('div', { classNames: ['stat-card-note'], text: note });

  card.appendChild(top);
  card.appendChild(valueEl);
  card.appendChild(labelEl);
  card.appendChild(noteEl);

  return card;
}

/**
 * Renders a grid of stat cards.
 *
 * @param {Array<{ label: string, value: string|number, icon?: string, note?: string }>} stats
 * @returns {HTMLElement} <div class="stat-grid">
 */
export function createStatGrid(stats = []) {
  const grid = createElement('div', { classNames: ['stat-grid'] });
  stats.forEach((stat) => grid.appendChild(createStatCard(stat)));
  return grid;
}

export default createStatGrid;

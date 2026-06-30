/**
 * components/dashboard/Sidebar.js
 * ─────────────────────────────────────────────────────────────────
 * Left navigation for the Admin Console (Phase 3.5.1 — Vault Console
 * Layout). Pure presentation: accepts the active route's id and
 * returns an <aside> element. Stays content-agnostic per
 * components/README.md — no service imports, no data fetching.
 *
 * Navigation targets are real, full-page links (plain <a href>). The
 * admin section is built as a small static multi-page app rather than
 * wiring into services/router.service.js's (still-unbuilt) dynamic
 * import path, so every link below works with a plain static file
 * server and survives a hard refresh — see admin/README.md.
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement } from '../../utils/dom.js';

/**
 * One entry per sidebar item. `id` matches the route id registered
 * in config/routes.config.js so callers can pass `activeRouteId`
 * straight from there.
 */
export const SIDEBAR_NAV_ITEMS = Object.freeze([
  { id: 'admin-dashboard', label: 'Dashboard', icon: '🏠', href: '/admin' },
  { id: 'admin-academic', label: 'Academic Structure', icon: '🎓', href: '/admin/academic' },
  { id: 'admin-resources', label: 'Resource Manager', icon: '📚', href: '/admin/resources' },
  { id: 'admin-archive', label: 'Archive Manager', icon: '🗄️', href: '/admin/archive' },
  { id: 'admin-users', label: 'User Management', icon: '👥', href: '/admin/users' },
  { id: 'admin-settings', label: 'Settings', icon: '⚙️', href: '/admin/settings' },
]);

/**
 * @param {{ activeRouteId?: string }} props
 * @returns {HTMLElement} <aside class="admin-sidebar">
 */
export function createSidebar({ activeRouteId = '' } = {}) {
  const aside = createElement('aside', {
    classNames: ['admin-sidebar'],
    attrs: { id: 'admin-sidebar', 'aria-label': 'Admin navigation sidebar' },
  });

  const eyebrow = createElement('div', {
    classNames: ['admin-sidebar-eyebrow'],
    text: 'Vault Console',
  });

  const nav = createElement('nav', {
    classNames: ['admin-nav'],
    attrs: { 'aria-label': 'Admin sections' },
  });

  SIDEBAR_NAV_ITEMS.forEach((item) => {
    const isActive = item.id === activeRouteId;

    const link = createElement('a', {
      classNames: isActive ? ['admin-nav-link', 'is-active'] : ['admin-nav-link'],
      attrs: {
        href: item.href,
        'data-route-id': item.id,
        ...(isActive ? { 'aria-current': 'page' } : {}),
      },
    });

    const icon = createElement('span', {
      classNames: ['admin-nav-icon'],
      attrs: { 'aria-hidden': 'true' },
      text: item.icon,
    });

    const label = createElement('span', { text: item.label });

    link.appendChild(icon);
    link.appendChild(label);
    nav.appendChild(link);
  });

  aside.appendChild(eyebrow);
  aside.appendChild(nav);

  return aside;
}

export default createSidebar;

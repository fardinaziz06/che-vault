/**
 * components/dashboard/Sidebar.js
 * ─────────────────────────────────────────────────────────────────
 * Left navigation for the Admin Console (Phase 3.5.1 — Vault Console
 * Layout). Pure presentation: accepts the active route's id and
 * returns an <aside> element. Stays content-agnostic per
 * components/README.md — no service imports, no data fetching.
 *
 * Navigation targets are real `<a href>` links, so every link below
 * still works with a plain static file server and survives a hard
 * refresh or JS failure — see admin/README.md.
 *
 * Milestone 2.2 (Navigation Intelligence & Dynamic User Experience):
 * each link also carries `data-router-link`, which
 * services/router.service.js#_onClick() looks for. When the router is
 * active (every admin page now calls router.init() after its own
 * initial mount — see each admin page's index.html bootstrap script)
 * and the destination's mount point already exists in the current
 * document (true here — all six admin pages share '#admin-app'), the
 * router intercepts the click and swaps the page content in place
 * instead of a full reload; Sidebar/Topbar themselves aren't touched
 * either way, so this is a behavioural change only, not a visual one.
 * If the router isn't active for any reason, the plain `href` above
 * still fires a normal navigation — this is additive, not a
 * replacement for the static-multi-page-app fallback.
 *
 * Milestone 2.1 (Unified Navigation): added createBackToVaultLink()
 * — a link back to /pages/vault/index.html, rendered between the
 * eyebrow and the section nav. Every one of the six admin pages goes
 * through this same Sidebar (via layouts/AdminLayout.js), so this is
 * the one place that gives all six "a clear way back to the Vault"
 * per the milestone spec, without editing each page individually.
 * Kept as its own small element (not appended to SIDEBAR_NAV_ITEMS)
 * since it isn't a console section — it never highlights as active,
 * unlike the items below it. Deliberately NOT a data-router-link:
 * Vault mounts into '#library-app' (Milestone 2.3 — shared with
 * Search, see config/routes.config.js), a document entirely separate
 * from the Admin Console's own '#admin-app', so this link always
 * needs a real navigation — see services/router.service.js's header
 * for why that's the correct scope, not a gap. (Milestone 2.3 doesn't
 * change this reasoning, only the id it's stated against — Vault
 * gained a same-shell sibling of its own [Search], it just isn't
 * this one.)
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

/** @returns {HTMLElement} <a class="admin-sidebar-back"> — see header comment. */
function createBackToVaultLink() {
  const link = createElement('a', {
    classNames: ['admin-sidebar-back'],
    attrs: { href: '/pages/vault' },
  });

  link.appendChild(createElement('span', { attrs: { 'aria-hidden': 'true' }, text: '←' }));
  link.appendChild(createElement('span', { text: 'Back to Vault' }));

  return link;
}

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
        'data-router-link': '',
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
  aside.appendChild(createBackToVaultLink());
  aside.appendChild(nav);

  return aside;
}

export default createSidebar;

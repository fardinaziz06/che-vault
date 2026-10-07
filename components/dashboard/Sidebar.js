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
 * eyebrow and the section nav. The sibling Home button provides a
 * direct way from the Management Center to the public ChE Vault homepage. Every one of the six admin pages goes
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
  // Sprint 2 Phase 3 (Admin Student Manager) — placed right after User
  // Management: the console's other people-directory section, and the
  // newest of the two. 🧑‍🎓 rather than 🎓 alone since Academic
  // Structure already owns 🎓 a few rows up.
  { id: 'admin-students', label: 'Student Manager', icon: '🧑‍🎓', href: '/admin/students' },
  // Sprint 3 Phase 3A (Admin Gallery Memory Management) — placed right
  // after Student Manager/before Settings, the same "newest section"
  // slot Student Manager itself took last time (see this array's own
  // Sprint 2 comment above). 📸 matches the icon the Public Gallery's
  // own empty state already uses (pages/gallery/GalleryPage.js), so
  // the glyph means "Gallery" consistently on both sides of the app.
  { id: 'admin-gallery', label: 'Gallery Manager', icon: '📸', href: '/admin/gallery' },
  // UI Polish phase (spec §12) — same "newest section, right before
  // Settings" slot Gallery Manager itself took last time. 👨‍🏫 is
  // unused by any other entry above.
  { id: 'admin-teachers', label: 'Teacher Manager', icon: '👨‍🏫', href: '/admin/teachers' },
  { id: 'admin-alumni', label: 'Alumni Manager', icon: '🎓', href: '/admin/alumni' },
  { id: 'admin-settings', label: 'Settings', icon: '⚙️', href: '/admin/settings' },
]);

function createSidebarHomeLink() {
  const link = createElement('a', {
    classNames: ['admin-sidebar-back', 'admin-sidebar-home'],
    attrs: { href: '/', 'aria-label': 'Go to ChE Vault home' },
  });
  link.appendChild(createElement('span', { classNames: ['admin-sidebar-back-icon'], attrs: { 'aria-hidden': 'true' }, html: `<svg viewBox="0 0 24 24" fill="none" width="17" height="17" aria-hidden="true" focusable="false">
  <path d="m3.75 10.75 8.25-7 8.25 7" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M5.75 10v9.25c0 .41.34.75.75.75h11c.41 0 .75-.34.75-.75V10" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
  <path d="M9.5 20v-5.25h5V20" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/>
</svg>` }));
  link.appendChild(createElement('span', { text: 'Home' }));
  return link;
}


/** @returns {HTMLElement} Button-like sidebar link back to the public Vault. */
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

  const sidebarHome = createSidebarHomeLink();
  const sidebarBack = createBackToVaultLink();

  aside.appendChild(eyebrow);
  aside.appendChild(sidebarHome);
  aside.appendChild(sidebarBack);
  aside.appendChild(nav);

  return aside;
}

export default createSidebar;

// Final navigation polish (2026-10-05): Home and Back to Vault remain
// shell-level utility links; their shared CSS keeps them aligned
// with the sidebar gutter in desktop and drawer layouts.

/**
 * components/dashboard/Topbar.js
 * ─────────────────────────────────────────────────────────────────
 * Top navigation bar for the Admin Console (Phase 3.5.1 — Vault
 * Console Layout). Pure presentation + local UI state only (the
 * profile dropdown open/closed state, the mobile sidebar toggle
 * button). Per components/README.md, it never imports a
 * services/*.service.js module directly — auth/session data and the
 * logout action are passed in as props/callbacks by the caller
 * (layouts/AdminLayout.js), which owns the data fetching.
 *
 * No additional functionality beyond what Phase 3.5.1 asks for: the
 * profile dropdown only opens/closes, and Logout simply calls back
 * out to whatever the caller wired up.
 *
 * Admin Settings — Backend Integration phase: `appName` is now an
 * optional prop (default: the same literal 'ChE Vault' this always
 * showed) rather than a hardcoded string, so a customized Application
 * Name (pages/admin/AdminSettingsPage.js, persisted via
 * services/settings.service.js) shows up here too — the most visible
 * "application-facing place" this app's own name appears. Still just
 * a prop: this component still never imports a service directly, per
 * components/README.md — layouts/AdminLayout.js (the caller, and
 * already components/README.md's one documented services-import
 * exception) is what actually calls getSettings().
 * ─────────────────────────────────────────────────────────────────
 */

import { createElement, on } from '../../utils/dom.js';

const BRAND_MARK_SVG = `
  <svg width="14" height="14" viewBox="0 0 14 14" fill="none" aria-hidden="true">
    <circle cx="7" cy="7" r="2.5" fill="#5DCAA5"/>
    <circle cx="2" cy="3" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <circle cx="12" cy="3" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <circle cx="2" cy="11" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <circle cx="12" cy="11" r="1.5" fill="#5DCAA5" opacity="0.6"/>
    <line x1="7" y1="7" x2="2" y2="3" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
    <line x1="7" y1="7" x2="12" y2="3" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
    <line x1="7" y1="7" x2="2" y2="11" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
    <line x1="7" y1="7" x2="12" y2="11" stroke="#5DCAA5" stroke-width="0.8" opacity="0.4"/>
  </svg>
`;

const CHEVRON_SVG = `
  <svg class="admin-profile-chevron" width="10" height="10" viewBox="0 0 10 10" fill="none" aria-hidden="true">
    <path d="M2 3.5L5 6.5L8 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
  </svg>
`;

/**
 * @param {{
 *   displayName: string,
 *   email: string,
 *   roleLabel: string,
 *   roleKey: string,
 *   appName?: string,
 *   onToggleSidebar?: () => void,
 *   onLogout?: () => void,
 * }} props
 * @returns {{ el: HTMLElement, destroy: () => void }}
 */
export function createTopbar({
  displayName,
  email,
  roleLabel,
  roleKey,
  appName,
  onToggleSidebar,
  onLogout,
} = {}) {
  const cleanups = [];

  const header = createElement('header', {
    classNames: ['admin-topbar'],
    attrs: { role: 'banner' },
  });

  // Mobile sidebar toggle
  const toggleBtn = createElement('button', {
    classNames: ['admin-sidebar-toggle'],
    attrs: { type: 'button', 'aria-label': 'Toggle navigation sidebar', 'aria-controls': 'admin-sidebar' },
    text: '☰',
  });
  cleanups.push(on(toggleBtn, 'click', () => onToggleSidebar?.()));

  // Brand
  const brand = createElement('a', {
    classNames: ['admin-brand'],
    attrs: { href: '/', 'aria-label': 'ChE Vault home' },
  });
  const brandMark = createElement('span', { classNames: ['admin-brand-mark'], html: BRAND_MARK_SVG });
  const brandText = createElement('span', { text: appName || 'ChE Vault' });
  brand.appendChild(brandMark);
  brand.appendChild(brandText);

  const spacer = createElement('div', { classNames: ['admin-topbar-spacer'] });

  // User name + role badge
  const userBlock = createElement('div', { classNames: ['admin-topbar-user'] });
  const nameEl = createElement('span', { classNames: ['admin-user-name'], text: displayName || 'Signed in' });
  const badgeEl = createElement('span', {
    classNames: ['admin-role-badge', `admin-role-badge--${roleKey || 'admin'}`],
    text: roleLabel || 'Admin',
  });

  // Profile dropdown
  const profile = createElement('div', { classNames: ['admin-profile'] });
  const profileTrigger = createElement('button', {
    classNames: ['admin-profile-trigger'],
    attrs: { type: 'button', 'aria-haspopup': 'true', 'aria-expanded': 'false' },
  });
  const avatar = createElement('span', {
    classNames: ['admin-avatar'],
    attrs: { 'aria-hidden': 'true' },
    text: (displayName || '?').trim().charAt(0).toUpperCase(),
  });
  const chevron = createElement('span', { html: CHEVRON_SVG });
  profileTrigger.appendChild(avatar);
  profileTrigger.appendChild(chevron);

  const profileMenu = createElement('div', {
    classNames: ['admin-profile-menu'],
    attrs: { role: 'menu', hidden: '' },
  });
  const emailEl = createElement('div', { classNames: ['admin-profile-email'], text: email || '' });
  const divider = createElement('div', { classNames: ['admin-profile-divider'] });
  const logoutBtn = createElement('button', {
    classNames: ['admin-logout-btn'],
    attrs: { type: 'button' },
    text: 'Log out',
  });
  cleanups.push(on(logoutBtn, 'click', () => onLogout?.()));

  profileMenu.appendChild(emailEl);
  profileMenu.appendChild(divider);
  profileMenu.appendChild(logoutBtn);

  const setOpen = (open) => {
    profile.classList.toggle('is-open', open);
    profileTrigger.setAttribute('aria-expanded', String(open));
    if (open) profileMenu.removeAttribute('hidden');
    else profileMenu.setAttribute('hidden', '');
  };

  cleanups.push(on(profileTrigger, 'click', (e) => {
    e.stopPropagation();
    setOpen(!profile.classList.contains('is-open'));
  }));

  // Close the dropdown when clicking anywhere outside it.
  cleanups.push(on(document, 'click', (e) => {
    if (!profile.contains(e.target)) setOpen(false);
  }));

  // Close on Escape for keyboard users.
  cleanups.push(on(document, 'keydown', (e) => {
    if (e.key === 'Escape') setOpen(false);
  }));

  profile.appendChild(profileTrigger);
  profile.appendChild(profileMenu);

  userBlock.appendChild(nameEl);
  userBlock.appendChild(badgeEl);
  userBlock.appendChild(profile);

  header.appendChild(toggleBtn);
  header.appendChild(brand);
  header.appendChild(spacer);
  header.appendChild(userBlock);

  return {
    el: header,
    destroy: () => cleanups.forEach((unsub) => unsub()),
  };
}

export default createTopbar;
